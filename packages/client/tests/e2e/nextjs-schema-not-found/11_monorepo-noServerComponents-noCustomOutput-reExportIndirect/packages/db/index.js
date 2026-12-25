const { PrismaClient } = require('@prisma-kb/client')

const db = new PrismaClient()

module.exports = { db }
