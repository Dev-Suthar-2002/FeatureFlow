import { 
    pgTable,
    text,
    timestamp,
    varchar,
    pgEnum,
    integer,
    unique,
    uuid,
    index,
} from "drizzle-orm/pg-core";

import { relations } from "drizzle-orm";

// ============================================
// ENUMS - Predefined Lists of Valid Values
// ============================================

export const featureStatusEnum = pgEnum("feature_status", [
    "open",
    "planned",
    "in_progress",
    "released",
    "rejected",
]);

export const userRoleEnum = pgEnum("user_role", [
    "user",
    "admin",
]);

export const voteTypeEnum = pgEnum("vote_type", ["upvote", "downvote"]);

// ============================================
// USERS TABLE - Clerk Integration
// ============================================

/**
 * Stores user data synced from Clerk
 * - id: Clerk's user ID (e.g., "user_2abc123xyz")
 * - role: Managed by YOUR app for permissions
 */
export const users = pgTable("users", {
    id: varchar("id", { length: 255 }).primaryKey(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    role: userRoleEnum("role").default("user").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
    // INDEX: Fast email lookups (for searching users by email)
    emailIdx: index("users_email_idx").on(table.email),
    
    // INDEX: Fast role-based queries (e.g., "find all admins")
    roleIdx: index("users_role_idx").on(table.role),
}));

// ============================================
// FEATURES TABLE
// ============================================

/**
 * Feature requests submitted by users
 * Uses UUID for globally unique IDs
 */
export const features = pgTable("features", {
    id: uuid("id").primaryKey().defaultRandom(), // Auto-generate UUIDs
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").notNull(),
    status: featureStatusEnum("status").default("open").notNull(),
    
    userId: varchar("user_id", { length: 255 })
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
    
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
    // INDEX: Filter features by status (e.g., "show me all open features")
    // Most common query: WHERE status = 'open'
    statusIdx: index("features_status_idx").on(table.status),
    
    // INDEX: Get all features by a specific user
    // Query: WHERE user_id = 'user_123'
    userIdIdx: index("features_user_id_idx").on(table.userId),
    
    // INDEX: Sort features by creation date (newest first)
    // Query: ORDER BY created_at DESC
    createdAtIdx: index("features_created_at_idx").on(table.createdAt),
    
    // COMPOSITE INDEX: Filter by status AND sort by date
    // Query: WHERE status = 'open' ORDER BY created_at DESC
    // This is FASTER than using two separate indexes
    statusCreatedAtIdx: index("features_status_created_at_idx").on(
        table.status,
        table.createdAt
    ),
}));

// ============================================
// VOTES TABLE
// ============================================

/**
 * Tracks user votes on features
 * Unique constraint prevents duplicate votes
 */
export const votes = pgTable("votes", {
    id: uuid("id").primaryKey().defaultRandom(),
    
    userId: varchar("user_id", { length: 255 })
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
    
    featureId: uuid("feature_id")
        .notNull()
        .references(() => features.id, { onDelete: "cascade" }),
    
    voteType: voteTypeEnum("vote_type").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
    // UNIQUE CONSTRAINT: One vote per user per feature (CRITICAL!)
    // Database will reject: INSERT INTO votes VALUES ('user_1', 'feature_1', 'upvote')
    // if user_1 already voted on feature_1
    uniqueUserFeature: unique("unique_user_feature").on(
        table.userId,
        table.featureId
    ),
    
    // INDEX: Get all votes by a user
    // Query: WHERE user_id = 'user_123'
    userIdIdx: index("votes_user_id_idx").on(table.userId),
    
    // INDEX: Get all votes for a feature (count votes)
    // Query: WHERE feature_id = 'uuid-123'
    featureIdIdx: index("votes_feature_id_idx").on(table.featureId),
    
    // INDEX: Filter votes by type (e.g., "show me all upvotes")
    // Query: WHERE vote_type = 'upvote'
    voteTypeIdx: index("votes_vote_type_idx").on(table.voteType),
}));

// ============================================
// COMMENTS TABLE
// ============================================

/**
 * User comments on features
 */
export const comments = pgTable("comments", {
    id: uuid("id").primaryKey().defaultRandom(),
    content: text("content").notNull(),
    
    featureId: uuid("feature_id")
        .notNull()
        .references(() => features.id, { onDelete: "cascade" }),
    
    userId: varchar("user_id", { length: 255 })
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
    
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
    // INDEX: Get all comments for a feature
    // Query: WHERE feature_id = 'uuid-123' ORDER BY created_at DESC
    // This is THE MOST COMMON query for comments
    featureIdIdx: index("comments_feature_id_idx").on(table.featureId),
    
    // INDEX: Get all comments by a user
    // Query: WHERE user_id = 'user_123'
    userIdIdx: index("comments_user_id_idx").on(table.userId),
    
    // INDEX: Sort comments by date
    // Query: ORDER BY created_at DESC
    createdAtIdx: index("comments_created_at_idx").on(table.createdAt),
    
    // COMPOSITE INDEX: Get feature comments sorted by date (MOST COMMON!)
    // Query: WHERE feature_id = 'uuid' ORDER BY created_at DESC
    featureIdCreatedAtIdx: index("comments_feature_id_created_at_idx").on(
        table.featureId,
        table.createdAt
    ),
}));

// ============================================
// DRIZZLE RELATIONS
// ============================================

export const usersRelations = relations(users, ({ many }) => ({
    features: many(features),
    votes: many(votes),
    comments: many(comments),
}));

export const featuresRelations = relations(features, ({ one, many }) => ({
    user: one(users, {
        fields: [features.userId],
        references: [users.id],
    }),
    votes: many(votes),
    comments: many(comments),
}));

export const votesRelations = relations(votes, ({ one }) => ({
    user: one(users, {
        fields: [votes.userId],
        references: [users.id],
    }),
    feature: one(features, {
        fields: [votes.featureId],
        references: [features.id],
    }),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
    user: one(users, {
        fields: [comments.userId],
        references: [users.id],
    }),
    feature: one(features, {
        fields: [comments.featureId],
        references: [features.id],
    }),
}));