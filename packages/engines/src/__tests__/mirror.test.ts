import { configureEnginesMirror, PRISMA_KB_ENGINES_MIRROR } from '../mirror'

const originalEnv = { ...process.env }

beforeEach(() => {
  delete process.env.PRISMA_BINARIES_MIRROR
  delete process.env.PRISMA_ENGINES_MIRROR
})

afterEach(() => {
  process.env = { ...originalEnv }
})

test('selects the Kingbase mirror when neither override is configured', () => {
  configureEnginesMirror()
  expect(process.env.PRISMA_ENGINES_MIRROR).toBe(PRISMA_KB_ENGINES_MIRROR)
})

test('preserves a custom engine mirror', () => {
  process.env.PRISMA_ENGINES_MIRROR = 'https://example.test/custom'
  configureEnginesMirror()
  expect(process.env.PRISMA_ENGINES_MIRROR).toBe('https://example.test/custom')
})

test('preserves a legacy binary mirror without setting a second override', () => {
  process.env.PRISMA_BINARIES_MIRROR = 'https://example.test/legacy'
  configureEnginesMirror()
  expect(process.env.PRISMA_BINARIES_MIRROR).toBe('https://example.test/legacy')
  expect(process.env.PRISMA_ENGINES_MIRROR).toBeUndefined()
})
