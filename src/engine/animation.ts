import { z } from 'zod'

/**
 * How a value travels from one keyframe to the next. Named eases are CSS's
 * cubic curves; `bezier` takes custom control points from the graph editor;
 * `hold` keeps the value until the next key.
 */
export const easeSchema = z.union([
  z.enum(['linear', 'hold', 'ease-in', 'ease-out', 'ease-in-out']),
  z.object({ bezier: z.tuple([z.number(), z.number(), z.number(), z.number()]) }),
])
export type Ease = z.infer<typeof easeSchema>

/** A keyframe; `frame` counts from the start of the clip. */
export const keyframeSchema = z.object({
  frame: z.number().int(),
  value: z.number(),
  ease: easeSchema.default('linear'),
})
export type Keyframe = z.infer<typeof keyframeSchema>

/** A number that may change over time. With no keys it is simply `value`. */
export const animatedSchema = z.object({
  value: z.number(),
  keys: z.array(keyframeSchema).default([]),
})
export type Animated = z.infer<typeof animatedSchema>

/** A list of numbers that animates element by element (mask outlines). Every key holds the same count. */
export const vectorKeyframeSchema = z.object({
  frame: z.number().int(),
  value: z.array(z.number()),
  ease: easeSchema.default('linear'),
})
export const animatedVectorSchema = z.object({
  value: z.array(z.number()),
  keys: z.array(vectorKeyframeSchema).default([]),
})
export type AnimatedVector = z.infer<typeof animatedVectorSchema>

// The math lives in ./keyframes, which has no zod, so the audio worklet can use it without
// bundling the schemas.
export {
  NAMED_EASES,
  applyEase,
  cubicBezier,
  evaluate,
  evaluateVector,
  setAt,
  shiftKeys,
  still,
  toggleAnimation,
} from './keyframes'
