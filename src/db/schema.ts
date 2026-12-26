import { pgTable, text, integer, jsonb, timestamp, serial, index } from 'drizzle-orm/pg-core';

export const authUsers = pgTable('auth_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const maharajStoreState = pgTable('maharaj_store_state', {
  id: text('id').primaryKey(),
  payload: jsonb('payload').notNull(),
  userCount: integer('user_count').notNull().default(0),
  depositCount: integer('deposit_count').notNull().default(0),
  withdrawalCount: integer('withdrawal_count').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const maharajStoreDailySnapshots = pgTable('maharaj_store_daily_snapshots', {
  dayKey: text('day_key').primaryKey(),
  payload: jsonb('payload').notNull(),
  userCount: integer('user_count').notNull().default(0),
  depositCount: integer('deposit_count').notNull().default(0),
  withdrawalCount: integer('withdrawal_count').notNull().default(0),
  savedAt: timestamp('saved_at', { withTimezone: true }).defaultNow().notNull(),
});

export const nexavipSupportConversations = pgTable(
  'nexavip_support_conversations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    userUidNumber: text('user_uid_number').notNull(),
    category: text('category').notNull(),
    status: text('status').notNull().default('open'),
    lastMessage: text('last_message').notNull(),
    lastSender: text('last_sender').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('nexavip_support_conversations_user_updated').on(table.userId, table.updatedAt),
  ]
);

export const nexavipSupportMessages = pgTable(
  'nexavip_support_messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => nexavipSupportConversations.id, { onDelete: 'cascade' }),
    sender: text('sender').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('nexavip_support_messages_conversation_created').on(table.conversationId, table.createdAt),
  ]
);
