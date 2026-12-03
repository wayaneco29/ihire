import * as yup from "yup";
import { isFuturePhilippineDateTime } from "@/utils/philippine-time";

export const jobEvaluationScheduleSchema = yup.object({
  scheduledAt: yup
    .string()
    .required("Choose an evaluation start date and time.")
    .test(
      "future-philippine-time",
      "Choose a future evaluation date and time.",
      (value) => isFuturePhilippineDateTime(value),
    ),
});

export type JobEvaluationScheduleValues = yup.InferType<
  typeof jobEvaluationScheduleSchema
>;
