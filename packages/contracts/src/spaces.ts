import { z } from 'zod';

const AllowedThreadTypeSchema = z.enum(['TEXT', 'LINK', 'MEDIA']);

export const SpaceMembershipRoleSchema = z.enum(['MEMBER', 'MODERATOR', 'CREATOR', 'ADMIN']);
export type SpaceMembershipRole = z.infer<typeof SpaceMembershipRoleSchema>;

export const SpaceVisibilityModeSchema = z.enum(['PUBLIC', 'RESTRICTED', 'PRIVATE']);
export type SpaceVisibilityMode = z.infer<typeof SpaceVisibilityModeSchema>;

export const SpaceStatusSchema = z.enum(['ACTIVE', 'ARCHIVED']);
export type SpaceStatus = z.infer<typeof SpaceStatusSchema>;

export const SpaceBanTypeSchema = z.enum(['BANNED', 'MUTED']);
export type SpaceBanType = z.infer<typeof SpaceBanTypeSchema>;

export const SpaceJoinRequestStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export type SpaceJoinRequestStatus = z.infer<typeof SpaceJoinRequestStatusSchema>;

export const SpaceFlairSchema = z.object({
  id: z.string().uuid(),
  spaceId: z.string().uuid(),
  name: z.string().min(1).max(50),
  slug: z.string().min(1).max(50),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Mã màu Hex không hợp lệ')
    .default('#DFD0B8'),
  backgroundHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Mã màu Hex không hợp lệ')
    .default('#393E46'),
  createdAt: z.string().datetime(),
});
export type SpaceFlair = z.infer<typeof SpaceFlairSchema>;

export const CreateFlairInputSchema = z.object({
  name: z.string().min(1).max(50),
  slug: z.string().min(1).max(50),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#DFD0B8'),
  backgroundHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#393E46'),
});
export type CreateFlairInput = z.infer<typeof CreateFlairInputSchema>;

export const SpaceRuleItemSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500),
});
export type SpaceRuleItem = z.infer<typeof SpaceRuleItemSchema>;

export const SpaceBanSummarySchema = z.object({
  banType: SpaceBanTypeSchema,
  reason: z.string(),
  expiresAt: z.string().datetime().nullable().optional(),
});
export type SpaceBanSummary = z.infer<typeof SpaceBanSummarySchema>;

export const SpaceSchema = z.object({
  id: z.string().uuid(),
  slug: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/, 'Slug chỉ gồm chữ thường, số, dấu gạch ngang và gạch dưới'),
  name: z.string().min(2).max(128),
  topic: z.string().min(2).max(64).default('DevOps & SRE'),
  description: z.string().max(1000).nullable().optional(),
  rules: z.array(SpaceRuleItemSchema).default([]),
  bannerUrl: z.string().url().nullable().optional(),
  iconUrl: z.string().url().nullable().optional(),
  isPrivate: z.boolean().default(false),
  visibilityMode: SpaceVisibilityModeSchema.default('PUBLIC'),
  status: SpaceStatusSchema.default('ACTIVE'),
  requireFlair: z.boolean().default(false),
  allowedThreadTypes: z.array(AllowedThreadTypeSchema).default(['TEXT', 'LINK', 'MEDIA']),
  minKarmaToPost: z.number().int().min(0).default(0),
  minAccountAgeDaysToPost: z.number().int().min(0).default(0),
  bannedKeywords: z.array(z.string()).default([]),
  joinQuestions: z.array(z.string().max(300)).default([]),
  creatorId: z.string().uuid(),
  membersCount: z.number().int().default(0),
  threadsCount: z.number().int().default(0),
  isJoined: z.boolean().default(false),
  myRole: SpaceMembershipRoleSchema.nullable().optional(),
  myBan: SpaceBanSummarySchema.nullable().optional(),
  myJoinRequestStatus: SpaceJoinRequestStatusSchema.nullable().optional(),
  flairs: z.array(SpaceFlairSchema).optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
});
export type Space = z.infer<typeof SpaceSchema>;

export const CreateSpaceInputSchema = z.object({
  slug: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_-]+$/),
  name: z.string().min(2).max(128),
  topic: z.string().min(2).max(64).default('DevOps & SRE').optional(),
  description: z.string().max(1000).optional(),
  rules: z.array(SpaceRuleItemSchema).optional(),
  isPrivate: z.boolean().default(false),
  visibilityMode: SpaceVisibilityModeSchema.optional(),
});
export type CreateSpaceInput = z.infer<typeof CreateSpaceInputSchema>;

export const UpdateSpaceInputSchema = z.object({
  name: z.string().min(2).max(128).optional(),
  topic: z.string().min(2).max(64).optional(),
  description: z.string().max(1000).nullable().optional(),
  rules: z.array(SpaceRuleItemSchema).max(20).optional(),
  bannerUrl: z.string().url().nullable().optional(),
  iconUrl: z.string().url().nullable().optional(),
  isPrivate: z.boolean().optional(),
  visibilityMode: SpaceVisibilityModeSchema.optional(),
  status: SpaceStatusSchema.optional(),
  requireFlair: z.boolean().optional(),
  allowedThreadTypes: z.array(AllowedThreadTypeSchema).min(1).max(3).optional(),
  minKarmaToPost: z.number().int().min(0).max(100000).optional(),
  minAccountAgeDaysToPost: z.number().int().min(0).max(3650).optional(),
  bannedKeywords: z.array(z.string().min(1).max(100)).max(100).optional(),
  joinQuestions: z.array(z.string().min(1).max(300)).max(5).optional(),
});
export type UpdateSpaceInput = z.infer<typeof UpdateSpaceInputSchema>;

export const SpaceMembershipSchema = z.object({
  userId: z.string().uuid(),
  spaceId: z.string().uuid(),
  role: SpaceMembershipRoleSchema,
  joinedAt: z.string().datetime(),
});
export type SpaceMembership = z.infer<typeof SpaceMembershipSchema>;

export const SpaceMemberItemSchema = z.object({
  userId: z.string().uuid(),
  username: z.string(),
  avatarUrl: z.string().url().nullable().optional(),
  role: SpaceMembershipRoleSchema,
  joinedAt: z.string().datetime(),
});
export type SpaceMemberItem = z.infer<typeof SpaceMemberItemSchema>;

export const UpdateSpaceMemberRoleInputSchema = z.object({
  role: z.enum(['MEMBER', 'MODERATOR']),
});
export type UpdateSpaceMemberRoleInput = z.infer<typeof UpdateSpaceMemberRoleInputSchema>;

export const TransferSpaceOwnershipInputSchema = z.object({
  newCreatorId: z.string().uuid(),
});
export type TransferSpaceOwnershipInput = z.infer<typeof TransferSpaceOwnershipInputSchema>;

export const SpaceBanSchema = z.object({
  id: z.string().uuid(),
  spaceId: z.string().uuid(),
  userId: z.string().uuid(),
  username: z.string(),
  banType: SpaceBanTypeSchema,
  reason: z.string(),
  expiresAt: z.string().datetime().nullable().optional(),
  bannedBy: z.string().uuid(),
  createdAt: z.string().datetime(),
});
export type SpaceBan = z.infer<typeof SpaceBanSchema>;

export const BanSpaceMemberInputSchema = z.object({
  userId: z.string().uuid(),
  banType: SpaceBanTypeSchema,
  reason: z.string().max(500).default(''),
  durationDays: z.number().int().min(1).max(3650).nullable().optional(),
});
export type BanSpaceMemberInput = z.infer<typeof BanSpaceMemberInputSchema>;

export const SpaceJoinRequestSchema = z.object({
  id: z.string().uuid(),
  spaceId: z.string().uuid(),
  userId: z.string().uuid(),
  username: z.string(),
  avatarUrl: z.string().url().nullable().optional(),
  answers: z.array(z.string()).default([]),
  status: SpaceJoinRequestStatusSchema,
  reviewedBy: z.string().uuid().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SpaceJoinRequest = z.infer<typeof SpaceJoinRequestSchema>;

export const CreateJoinRequestInputSchema = z.object({
  answers: z.array(z.string().max(1000)).max(5).default([]),
});
export type CreateJoinRequestInput = z.infer<typeof CreateJoinRequestInputSchema>;

export const ReviewJoinRequestInputSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
});
export type ReviewJoinRequestInput = z.infer<typeof ReviewJoinRequestInputSchema>;
