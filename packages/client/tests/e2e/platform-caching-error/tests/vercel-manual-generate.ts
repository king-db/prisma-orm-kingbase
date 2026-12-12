import { PrismaClient } from '@prisma-kb/client'

test('vercel env var + manual generate', () => {
  const prisma = new PrismaClient()
  prisma.$connect()
})
