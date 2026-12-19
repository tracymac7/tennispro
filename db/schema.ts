import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core'

// Only an opaque, server-issued checkout identity is shared with OPCPay.
export const buyers = sqliteTable('pay_buyers', {
  tokenHash: text('token_hash').primaryKey(),
  buyer: text('buyer').notNull().unique(),
  created: integer('created').notNull(),
})

export const reviews = sqliteTable('pay_reviews', {
  review: text('review').primaryKey(),
  buyer: text('buyer').notNull().references(() => buyers.buyer),
  sku: text('sku').notNull(),
  cents: integer('cents').notNull(),
  purchase: text('purchase').notNull().unique(),
  redeem: text('redeem').notNull().unique(),
  callback: text('callback'),
  quotaUnit: text('quota_unit'),
  priceVersion: text('price_version'),
  units: integer('units').notNull(),
  reason: text('reason').notNull(),
  state: text('state').notNull(),
  created: integer('created').notNull(),
  attempted: integer('attempted'),
  granted: integer('granted'),
  receipt: text('receipt'),
}, t => [index('review_buyer').on(t.buyer, t.created)])

export const limits = sqliteTable('pay_limits', {
  bucket: text('bucket').primaryKey(),
  since: integer('since').notNull(),
  hits: integer('hits').notNull()
})
