import { PrismaClient } from '@prisma-kb/client'

async function main() {
  const prisma = new PrismaClient()

  // @ts-expect-error
  prisma.$on('beforeExit', () => {})
}

void main()
