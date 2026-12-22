import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export function useTemporaryHome() {
  const home = mkdtempSync(path.join(tmpdir(), 'recall-test-'))
  process.env.BOOKMARK_RECALL_HOME = path.join(home, 'data')
  return home
}

const link = (name, url, extra = {}) => ({ type: 'url', name, url, date_added: '13397875203000000', ...extra })
const folder = (name, children) => ({ type: 'folder', name, children })

/** Synthetic Chromium profile with a localized toolbar name. */
export function chromiumFile(directory, extraLinks = []) {
  const file = path.join(directory, 'Bookmarks')
  writeFileSync(file, JSON.stringify({
    version: 1,
    roots: {
      bookmark_bar: folder('Lesezeichenleiste', [
        folder('Cld', [
          folder('AWS', [
            link('Terraform S3 backend with state locking', 'https://developer.hashicorp.com/terraform/language/backend/s3'),
            link('EC2 instances', 'https://eu-central-1.console.aws.amazon.com/ec2/home#Instances:'),
            link('EC2 volumes', 'https://eu-central-1.console.aws.amazon.com/ec2/home#Volumes:'),
          ]),
          link('Learnk8s: Kubernetes production checklist', 'https://learnk8s.io/production-best-practices'),
        ]),
        folder('Private', [link('Terraform salary negotiation', 'https://example.org/salary')]),
        link('Internal Grafana terraform', 'https://grafana.corp.internal/d/1'),
        link('Shared terraform design', 'https://docs.example.com/d?resourcekey=s3cr3t&view=1'),
        link('Bookmarklet', 'javascript:alert(1)'),
        ...extraLinks,
      ]),
      other: folder('Weitere Lesezeichen', [link('Lüftung im Altbau', 'https://example.de/lueftung')]),
      synced: folder('Mobile', []),
    },
  }))
  return file
}
