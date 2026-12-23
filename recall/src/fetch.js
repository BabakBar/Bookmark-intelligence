import { lookup } from 'node:dns'
import { request as requestHttp } from 'node:http'
import { request as requestHttps } from 'node:https'
import { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { isPrivateAddress } from './privacy.js'

const DECODERS = { gzip: createGunzip, 'x-gzip': createGunzip, br: createBrotliDecompress, deflate: createInflate }

/** Runs for the connection itself, so a second DNS answer cannot point it at your network. */
export function publicLookup(hostname, options, callback, resolve = lookup) {
  resolve(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error)
    if (addresses.some(({ address }) => isPrivateAddress(address))) return callback(new Error('private address'))
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

/** The part of fetch() that enrichment needs, without following redirects. */
export function fetchPublic(url, { headers, signal, lookup: resolveHost = publicLookup } = {}) {
  const send = url.protocol === 'https:' ? requestHttps : requestHttp
  // Behind a proxy the connection goes to the proxy, which may well be on the private network.
  const connection = process.env.NODE_USE_ENV_PROXY === '1' ? {} : { lookup: resolveHost }
  return new Promise((resolve, reject) => {
    const receive = (incoming) => {
      const { statusCode: status, headers: received } = incoming
      const decoder = DECODERS[received['content-encoding']?.toLowerCase()]?.()
      if (decoder) incoming.on('error', (error) => decoder.destroy(error)).pipe(decoder).on('close', () => incoming.destroy())
      const body = [204, 205, 304].includes(status) ? null : Readable.toWeb(decoder ?? incoming)
      const kept = ['content-type', 'location'].filter((name) => received[name])
      return new Response(body, { status, headers: kept.map((name) => [name, received[name]]) })
    }
    const outgoing = send(url, { ...connection, signal, headers: { ...headers, 'accept-encoding': 'gzip, br' } }, (incoming) => {
      // Some sites answer with statuses such as 999, which Response refuses.
      if (incoming.statusCode < 200 || incoming.statusCode > 599) {
        outgoing.destroy()
        return reject(new Error(`HTTP ${incoming.statusCode}`))
      }
      resolve(receive(incoming))
    })
    outgoing.on('error', reject)
    outgoing.end()
  })
}
