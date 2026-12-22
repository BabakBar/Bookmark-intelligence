import { expect, test } from 'bun:test'
import { canonicalizeUrl } from './bookmarkUrl'

test('keeps console destinations distinct', () => {
  const vms = canonicalizeUrl('https://portal.azure.com/#view/VirtualMachines')
  const vnets = canonicalizeUrl('https://portal.azure.com/#view/VirtualNetworks')
  expect(vms).not.toBe(vnets)

  const ec2 = 'https://eu-central-1.console.aws.amazon.com/ec2/home?region=eu-central-1'
  expect(canonicalizeUrl(`${ec2}#Instances:`)).not.toBe(canonicalizeUrl(`${ec2}#Volumes:`))
  expect(canonicalizeUrl(vms)).toBe(vms)
})

test('still drops in-page anchors and text fragments', () => {
  expect(canonicalizeUrl('https://www.example.com/a/#install')).toBe('https://example.com/a')
  expect(canonicalizeUrl('https://example.com/a#:~:text=x/y')).toBe('https://example.com/a')
})
