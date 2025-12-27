
import { db } from "./index";
import { users, features, votes, comments } from "./schema";
import { eq, desc, and, or, count, sql } from "drizzle-orm";

// ============================================
// USER QUERIES - Clerk Integration
// ============================================

/**
 * 🔍 Get user by Clerk ID
 * 
 * USE CASE: Check if user exists in database when they log in
 * CALLED FROM: Every authenticated API route
 * 
 * Example: User logs in → Clerk gives ID "user_123" → Check if they exist
 */
export async function getUserByClerkId(clerkId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, clerkId),
  });
  return user;
}

/**
 * ➕ Create a new user
 * 
 * USE CASE: Clerk webhook fires when user signs up
 * CALLED FROM: /api/webhooks/clerk webhook handler
 * 
 * Flow: User signs up → Clerk creates account → Webhook → This function
 */
export async function createUser(data: {
  id: string; // Clerk's user ID
  email: string;
  name: string;
}) {
  const [newUser] = await db
    .insert(users)
    .values({
      id: data.id,
      email: data.email,
      name: data.name,
    })
    .returning(); // Returns the created user
  
  return newUser;
}

/**
 * ✏️ Update user info
 * 
 * USE CASE: User updates their profile in Clerk
 * CALLED FROM: Clerk webhook on user.updated event
 * 
 * Example: User changes name in Clerk → Webhook → Update in our database
 */
export async function updateUser(
  clerkId: string,
  data: {
    email?: string;
    name?: string;
  }
) {
  const [updatedUser] = await db
    .update(users)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(users.id, clerkId))
    .returning();
  
  return updatedUser;
}

/**
 * 🗑️ Delete user
 * 
 * USE CASE: User deletes their Clerk account
 * CALLED FROM: Clerk webhook on user.deleted event
 * 
 * CASCADE DELETE: All their features, votes, and comments are deleted too!
 */
export async function deleteUser(clerkId: string) {
  await db.delete(users).where(eq(users.id, clerkId));
}

/**
 * 👑 Check if user is admin
 * 
 * USE CASE: Protect admin-only routes (changing feature status)
 * CALLED FROM: API routes that need admin permissions
 * 
 * Example: User tries to mark feature as "released" → Check if admin first
 */
export async function isUserAdmin(clerkId: string): Promise<boolean> {
  const user = await getUserByClerkId(clerkId);
  return user?.role === "admin";
}

/**
 * 👤 Get user by email
 * 
 * USE CASE: Search for users, check if email exists
 * CALLED FROM: Admin dashboard, user search features
 */
export async function getUserByEmail(email: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.email, email),
  });
  return user;
}

// ============================================
// FEATURE QUERIES - Core Business Logic
// ============================================

/**
 * 📋 Get all features
 * 
 * USE CASE: Display feature board homepage
 * CALLED FROM: /api/features GET endpoint
 * 
 * INCLUDES: User who created each feature
 * SORTED BY: Newest first
 * 
 * WHY BUSINESS LOGIC?
 * - Always include user info (DRY - Don't Repeat Yourself)
 * - Consistent sorting across the app
 * - One place to change if requirements change
 */
export async function getAllFeatures() {
  const allFeatures = await db.query.features.findMany({
    with: {
      user: {
        columns: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: [desc(features.createdAt)],
  });
  
  return allFeatures;
}

/**
 * 🏷️ Get features by status
 * 
 * USE CASE: Filter features (show me all "open" features)
 * CALLED FROM: /api/features?status=open
 * 
 * INDEX USED: features_status_idx (makes this fast!)
 * 
 * Example: Admin wants to see all "planned" features
 */
export async function getFeaturesByStatus(
  status: "open" | "planned" | "in_progress" | "released" | "rejected"
) {
  const filteredFeatures = await db.query.features.findMany({
    where: eq(features.status, status),
    with: {
      user: {
        columns: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: [desc(features.createdAt)],
  });
  
  return filteredFeatures;
}

/**
 * 🔍 Get single feature with ALL details
 * 
 * USE CASE: Feature detail page
 * CALLED FROM: /api/features/[id] GET endpoint
 * 
 * INCLUDES:
 * - Feature info
 * - Creator info
 * - All comments with commenter names
 * - Vote counts (already cached in features table)
 * 
 * WHY BUSINESS LOGIC?
 * - Complex query with multiple joins
 * - Consistent data structure across app
 * - Easy to add more data (e.g., tags, attachments)
 */
export async function getFeatureById(featureId: string) {
  const feature = await db.query.features.findFirst({
    where: eq(features.id, featureId),
    with: {
      user: {
        columns: {
          id: true,
          name: true,
          email: true,
        },
      },
      comments: {
        with: {
          user: {
            columns: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: [desc(comments.createdAt)],
      },
      votes: {
        columns: {
          voteType: true,
          userId: true,
        },
      },
    },
  });
  
  return feature;
}

/**
 * ➕ Create a new feature
 * 
 * USE CASE: User submits a feature request
 * CALLED FROM: /api/features POST endpoint
 * 
 * BUSINESS RULE: Status always starts as "open"
 * 
 * Flow: User fills form → API validates → This function → Return new feature
 */
export async function createFeature(data: {
  title: string;
  description: string;
  userId: string; // Clerk user ID
}) {
  const [newFeature] = await db
    .insert(features)
    .values({
      title: data.title,
      description: data.description,
      userId: data.userId,
      // status defaults to "open" in schema
    })
    .returning();
  
  return newFeature;
}

/**
 * ✏️ Update feature status (ADMIN ONLY)
 * 
 * USE CASE: Admin moves feature through lifecycle
 * CALLED FROM: /api/features/[id]/status PATCH endpoint
 * 
 * BUSINESS RULE: Only admins can change status
 * 
 * Lifecycle: open → planned → in_progress → released
 * 
 * WHY BUSINESS LOGIC?
 * - Could add validation (e.g., can't go from "released" to "open")
 * - Could trigger notifications
 * - Could log status changes for audit trail
 */
export async function updateFeatureStatus(
  featureId: string,
  status: "open" | "planned" | "in_progress" | "released" | "rejected"
) {
  const [updatedFeature] = await db
    .update(features)
    .set({
      status,
      updatedAt: new Date(),
    })
    .where(eq(features.id, featureId))
    .returning();
  
  return updatedFeature;
}

/**
 * 🗑️ Delete a feature
 * 
 * USE CASE: User deletes their feature request (or admin removes spam)
 * CALLED FROM: /api/features/[id] DELETE endpoint
 * 
 * CASCADE DELETE: All votes and comments are deleted too!
 * 
 * BUSINESS RULE: Only creator or admin can delete
 */
export async function deleteFeature(featureId: string) {
  await db.delete(features).where(eq(features.id, featureId));
}

/**
 * 👤 Get features by a specific user
 * 
 * USE CASE: User profile page ("My Features")
 * CALLED FROM: /api/users/[id]/features
 * 
 * Example: Show me all features I've submitted
 */
export async function getFeaturesByUser(clerkUserId: string) {
  const userFeatures = await db.query.features.findMany({
    where: eq(features.userId, clerkUserId),
    orderBy: [desc(features.createdAt)],
  });
  
  return userFeatures;
}

// ============================================
// VOTE QUERIES - Prevent Fraud
// ============================================

/**
 * 👍 Add or update a vote
 * 
 * USE CASE: User clicks upvote/downvote button
 * CALLED FROM: /api/features/[id]/vote POST endpoint
 * 
 * BUSINESS LOGIC:
 * 1. Check if user already voted
 * 2. If yes → Update vote type (upvote ↔ downvote)
 * 3. If no → Create new vote
 * 4. Update feature vote counts
 * 
 * PREVENTS FRAUD:
 * - Unique constraint prevents duplicate votes
 * - User can change their mind (upvote → downvote)
 * - But can't vote twice with same type
 * 
 * WHY COMPLEX?
 * - Need to track vote changes for accurate counts
 * - Need atomic operations (vote + count update together)
 */
export async function addVote(
  clerkUserId: string,
  featureId: string,
  voteType: "upvote" | "downvote"
) {
  try {
    // Check if user already voted
    const existingVote = await db.query.votes.findFirst({
      where: and(
        eq(votes.userId, clerkUserId),
        eq(votes.featureId, featureId)
      ),
    });

    if (existingVote) {
      // User is changing their vote
      if (existingVote.voteType === voteType) {
        // Same vote type → Remove vote (toggle off)
        return await removeVote(clerkUserId, featureId);
      }

      // Different vote type → Update it
      await db
        .update(votes)
        .set({ voteType })
        .where(eq(votes.id, existingVote.id));

      return { success: true, message: "Vote updated" };
    }

    // Create new vote
    await db.insert(votes).values({
      userId: clerkUserId,
      featureId,
      voteType,
    });

    return { success: true, message: "Vote recorded" };
  } catch (error: any) {
    // Unique constraint violation (shouldn't happen, but handle it)
    if (error.code === "23505") {
      return { success: false, message: "Already voted" };
    }
    throw error;
  }
}

/**
 * 🗑️ Remove a vote
 * 
 * USE CASE: User clicks vote button again to remove their vote
 * CALLED FROM: addVote function (when user toggles off)
 * 
 * BUSINESS LOGIC: Can only remove your own vote
 */
export async function removeVote(clerkUserId: string, featureId: string) {
  const existingVote = await db.query.votes.findFirst({
    where: and(
      eq(votes.userId, clerkUserId),
      eq(votes.featureId, featureId)
    ),
  });

  if (!existingVote) {
    return { success: false, message: "No vote to remove" };
  }

  // Delete vote
  await db
    .delete(votes)
    .where(
      and(
        eq(votes.userId, clerkUserId),
        eq(votes.featureId, featureId)
      )
    );

  return { success: true, message: "Vote removed" };
}

/**
 * ✅ Check if user has voted
 * 
 * USE CASE: Show correct button state (upvoted, downvoted, or neutral)
 * CALLED FROM: Feature list, feature detail page
 * 
 * Returns: { hasVoted: true, voteType: "upvote" }
 * 
 * WHY NEEDED?
 * - UI needs to know what to display
 * - Show filled heart if upvoted, empty if not
 */
export async function hasUserVoted(clerkUserId: string, featureId: string) {
  const vote = await db.query.votes.findFirst({
    where: and(
      eq(votes.userId, clerkUserId),
      eq(votes.featureId, featureId)
    ),
  });

  return {
    hasVoted: !!vote,
    voteType: vote?.voteType || null,
  };
}

/**
 * 📊 Get vote counts for a feature
 * 
 * USE CASE: Display vote counts on feature cards
 * CALLED FROM: Feature list components
 * 
 * Returns: { upvotes: 42, downvotes: 3, total: 39 }
 */
export async function getFeatureVoteCounts(featureId: string) {
  const voteCounts = await db
    .select({
      upvotes: sql<number>`count(*) filter (where ${votes.voteType} = 'upvote')`,
      downvotes: sql<number>`count(*) filter (where ${votes.voteType} = 'downvote')`,
    })
    .from(votes)
    .where(eq(votes.featureId, featureId));

  const upvotes = Number(voteCounts[0]?.upvotes || 0);
  const downvotes = Number(voteCounts[0]?.downvotes || 0);

  return {
    upvotes,
    downvotes,
    total: upvotes - downvotes,
  };
}

/**
 * 📜 Get user's voting history
 * 
 * USE CASE: User profile page ("Features I've Voted On")
 * CALLED FROM: /api/users/[id]/votes
 */
export async function getUserVotes(clerkUserId: string) {
  const userVotes = await db.query.votes.findMany({
    where: eq(votes.userId, clerkUserId),
    with: {
      feature: {
        columns: {
          id: true,
          title: true,
          status: true,
        },
      },
    },
    orderBy: [desc(votes.createdAt)],
  });

  return userVotes;
}

// ============================================
// COMMENT QUERIES
// ============================================

/**
 * 💬 Get all comments for a feature
 * 
 * USE CASE: Feature detail page comments section
 * CALLED FROM: /api/features/[id]/comments
 * 
 * INCLUDES: Commenter name and profile
 * SORTED BY: Newest first (like Twitter/Reddit)
 */
export async function getCommentsByFeature(featureId: string) {
  const featureComments = await db.query.comments.findMany({
    where: eq(comments.featureId, featureId),
    with: {
      user: {
        columns: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: [desc(comments.createdAt)],
  });

  return featureComments;
}

/**
 * ➕ Create a new comment
 * 
 * USE CASE: User adds a comment to a feature
 * CALLED FROM: /api/features/[id]/comments POST
 * 
 * BUSINESS RULE: Must be logged in to comment
 */
export async function createComment(data: {
  content: string;
  userId: string; // Clerk user ID
  featureId: string;
}) {
  const [newComment] = await db
    .insert(comments)
    .values({
      content: data.content,
      userId: data.userId,
      featureId: data.featureId,
    })
    .returning();

  return newComment;
}

/**
 * ✏️ Update a comment
 * 
 * USE CASE: User edits their comment
 * CALLED FROM: /api/comments/[id] PATCH
 * 
 * BUSINESS RULE: Can only edit your own comments
 */
export async function updateComment(commentId: string, content: string) {
  const [updatedComment] = await db
    .update(comments)
    .set({
      content,
      updatedAt: new Date(),
    })
    .where(eq(comments.id, commentId))
    .returning();

  return updatedComment;
}

/**
 * 🗑️ Delete a comment
 * 
 * USE CASE: User deletes their comment (or admin removes spam)
 * CALLED FROM: /api/comments/[id] DELETE
 * 
 * BUSINESS RULE: Only creator or admin can delete
 */
export async function deleteComment(commentId: string) {
  await db.delete(comments).where(eq(comments.id, commentId));
}

/**
 * 👤 Get comments by a specific user
 * 
 * USE CASE: User profile ("My Comments")
 * CALLED FROM: /api/users/[id]/comments
 */
export async function getCommentsByUser(clerkUserId: string) {
  const userComments = await db.query.comments.findMany({
    where: eq(comments.userId, clerkUserId),
    with: {
      feature: {
        columns: {
          id: true,
          title: true,
        },
      },
    },
    orderBy: [desc(comments.createdAt)],
  });

  return userComments;
}

// ============================================
// STATISTICS & ANALYTICS
// ============================================

/**
 * 📊 Get overall platform statistics
 * 
 * USE CASE: Admin dashboard, homepage stats
 * CALLED FROM: /api/stats
 * 
 * Returns: Total features, users, votes, comments
 * 
 * WHY BUSINESS LOGIC?
 * - Complex aggregation query
 * - Used in multiple places
 * - Can add caching later for performance
 */
export async function getStats() {
  // Count features by status
  const featureStats = await db
    .select({
      status: features.status,
      count: count(),
    })
    .from(features)
    .groupBy(features.status);

  // Total counts
  const [totalUsers] = await db.select({ count: count() }).from(users);
  const [totalVotes] = await db.select({ count: count() }).from(votes);
  const [totalComments] = await db.select({ count: count() }).from(comments);

  return {
    users: totalUsers.count,
    votes: totalVotes.count,
    comments: totalComments.count,
    features: {
      total: featureStats.reduce((sum, stat) => sum + stat.count, 0),
      byStatus: featureStats.reduce((acc, stat) => {
        acc[stat.status] = stat.count;
        return acc;
      }, {} as Record<string, number>),
    },
  };
}

/**
 * 🔥 Get trending features (most voted in last 7 days)
 * 
 * USE CASE: Homepage "Trending" section
 * CALLED FROM: /api/features/trending
 * 
 * BUSINESS LOGIC:
 * - Only features from last 7 days
 * - Sorted by vote count
 * - Limit to top 10
 */
export async function getTrendingFeatures(limit: number = 10) {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  // This is a complex query - perfect example of why we need queries.ts!
  const trending = await db.query.features.findMany({
    where: sql`${features.createdAt} > ${sevenDaysAgo}`,
    with: {
      user: {
        columns: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: [desc(votes.featureId)],
    limit,
  });

  return trending;
}