import { PrismaClient } from '@prisma-kb/client'

async function main() {
  const prisma = new PrismaClient()

  const users = await prisma.user.findMany({})

  console.log(users)
}

void main()
