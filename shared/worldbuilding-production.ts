import { z } from "zod";

export const productionModeSchema = z.enum(["video", "comic"]);
export type ProductionMode = z.infer<typeof productionModeSchema>;

const planHeaderSchema = {
  title: z.string().min(1).max(100),
  overview: z.string().max(240),
};

export const videoProductionPlanSchema = z
  .object({
    mode: z.literal("video"),
    ...planHeaderSchema,
    shots: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(8),
            beat: z.string().min(1).max(48),
            duration: z.string().min(1).max(20),
            shotType: z.string().min(1).max(72),
            camera: z.string().min(1).max(100),
            composition: z.string().min(1).max(140),
            soundOrTransition: z.string().min(1).max(120),
          })
          .strict()
      )
      .min(4)
      .max(8),
  })
  .strict();

export const comicProductionPlanSchema = z
  .object({
    mode: z.literal("comic"),
    ...planHeaderSchema,
    panels: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(8),
            frameShape: z.enum(["wide", "vertical", "square", "inset"]),
            panelSize: z.string().min(1).max(36),
            framing: z.string().min(1).max(100),
            focalPoint: z.string().min(1).max(120),
            eyeFlow: z.string().min(1).max(100),
            balloonPlacement: z.string().min(1).max(100),
            rhythm: z.string().min(1).max(100),
          })
          .strict()
      )
      .min(4)
      .max(8),
  })
  .strict();

export const productionPlanSchema = z.discriminatedUnion("mode", [
  videoProductionPlanSchema,
  comicProductionPlanSchema,
]);

export type VideoProductionPlan = z.infer<typeof videoProductionPlanSchema>;
export type ComicProductionPlan = z.infer<typeof comicProductionPlanSchema>;
export type ProductionPlan = z.infer<typeof productionPlanSchema>;
