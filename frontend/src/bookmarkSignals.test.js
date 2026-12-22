import { describe, expect, test } from 'bun:test'
import { deriveBookmarkMetadata } from './bookmarkSignals'

function metadata(title, url, folders = ['Dev']) {
  const domain = new URL(url).hostname
  return deriveBookmarkMetadata({
    title,
    url,
    domain,
    originalFolders: folders,
    rootFolders: [folders[0]],
  })
}

describe('bookmark signals', () => {
  test('does not classify every HTTPS URL as networking', () => {
    const result = metadata('Python documentation', 'https://docs.python.org/3/')

    expect(result.topics).toContain('python')
    expect(result.topics).not.toContain('networking')
  })

  test('uses boundary-aware topic matching', () => {
    const generic = metadata('Google Cloud guide', 'https://cloud.google.com/docs')
    const networking = metadata(
      'TCP and DNS networking guide',
      'https://example.com/networking',
    )

    expect(generic.topics).not.toContain('go')
    expect(networking.topics).toContain('networking')
  })

  test('matches provider and content type on whole hosts, not substrings', () => {
    expect(metadata('Files', 'https://dropbox.com/x').contentType).toBe('reference')
    expect(metadata('Thread', 'https://x.com/a/1').contentType).toBe('discussion')
    expect(metadata('Chat', 'https://whatsapp.com/x').contentType).toBe('reference')
    expect(metadata('AWS docs', 'https://docs.aws.amazon.com/').contentType).toBe('documentation')
    expect(metadata('Laws of UX', 'https://lawsofux.com/').provider).not.toBe('AWS')
    expect(metadata('AWS modules', 'https://github.com/a/b').provider).toBe('GitHub')
  })

  test('recognizes Go without matching the verb', () => {
    expect(metadata('Learn Go', 'https://example.com/').topics).toContain('go')
    expect(metadata('Places to go today', 'https://example.com/').topics).not.toContain('go')
  })
})
