import { PrismaClient } from '@prisma-kb/client'

async function main() {
  const prisma = new PrismaClient()

  prisma.$on('beforeExit', () => {})
}

void main()
