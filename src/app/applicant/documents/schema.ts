import * as yup from "yup";
import type { UploadFile } from "antd";
import {
  PDS_EDUCATION_NOT_LINKED_VALUE,
  TOR_EDUCATION_LEVEL_OPTIONS,
} from "@/constants/pds-options";

const totalUnitsSchema = () =>
  yup
    .number()
    .transform((value, originalValue) => originalValue === "" ? null : value)
    .nullable()
    .optional()
    .min(0, "Units cannot be negative.")
    .max(99999999.99, "Enter no more than 99,999,999.99 units.")
    .test(
      "two-decimal-places",
      "Enter up to two decimal places.",
      (value) => value == null || Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    );

const educationTextSchema = (label: string, maxLength = 500) =>
  yup
    .string()
    .transform((value, originalValue) =>
      typeof originalValue === "string" && !originalValue.trim()
        ? null
        : value?.trim(),
    )
    .nullable()
    .max(maxLength, `${label} must be ${maxLength} characters or fewer.`);

const educationYearSchema = (futureYears = 0) =>
  yup
    .number()
    .transform((value, originalValue) =>
      originalValue === "" || originalValue == null ? null : value,
    )
    .nullable()
    .optional()
    .integer("Enter a whole year.")
    .min(1900, "Enter a year from 1900 onward.")
    .max(
      new Date().getFullYear() + futureYears,
      futureYears
        ? `Enter a year no more than ${futureYears} years ahead.`
        : "A year cannot be in the future.",
    );

const educationPeriodToSchema = () =>
  educationYearSchema(6).test(
    "period-order",
    "End year must be the same as or later than the start year.",
    function (value) {
      return (
        value == null ||
        this.parent.periodFrom == null ||
        value >= this.parent.periodFrom
      );
    },
  );

const documentUploadSchemaBase = yup.object({
  files: yup
    .array()
    .of(yup.mixed<UploadFile>().required())
    .min(1, "Choose a document file.")
    .required("Choose a document file."),
  trainingHours: yup
    .number()
    .transform((value, originalValue) =>
      originalValue === "" ? null : value,
    )
    .nullable()
    .optional()
    .min(0, "Hours cannot be negative.")
    .max(999999.99, "Enter no more than 999,999.99 hours.")
    .test(
      "two-decimal-places",
      "Enter up to two decimal places.",
      (value) => value == null || Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    ),
  certificateType: yup
    .string()
    .trim()
    .max(200, "Certificate type must be 200 characters or fewer.")
    .optional(),
  certificateIssuer: yup
    .string()
    .trim()
    .max(500, "Issuer must be 500 characters or fewer.")
    .optional(),
  certificateDate: yup
    .string()
    .nullable()
    .optional()
    .matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: "Choose a valid certificate date.",
      excludeEmptyString: true,
    }),
  totalUnits: totalUnitsSchema(),
  isGraduated: yup.boolean().default(false),
  collegeDegreeCompleted: yup.boolean().default(false),
  pdsLearningDevelopmentId: yup.string().optional(),
  pdsEducationId: yup.string().optional(),
  currentHighestEducationLevel: yup.string().optional(),
  schoolName: educationTextSchema("School name"),
  degreeCourse: educationTextSchema("Degree or course"),
  periodFrom: educationYearSchema(),
  periodTo: educationPeriodToSchema(),
  highestLevelUnitsEarned: educationTextSchema(
    "Highest level or units earned",
  ),
  honorsReceived: educationTextSchema("Scholarship or honors received"),
  graduateDegreeType: yup.string().optional(),
});

export const documentUploadSchema = (
  isTrainingCertificate: boolean,
  isTranscript: boolean,
) =>
  documentUploadSchemaBase.shape({
    certificateTitle: isTrainingCertificate
      ? yup
          .string()
          .trim()
          .required("Enter the certificate title.")
          .max(200, "Certificate titles must be 200 characters or fewer.")
      : yup.string().optional(),
    totalUnits: isTranscript
      ? totalUnitsSchema().when(
          [
            "currentHighestEducationLevel",
            "isGraduated",
            "pdsEducationId",
          ],
          {
            is: (
              level: string,
              graduated: boolean,
              pdsEducationId: string,
            ) =>
              level === "GRADUATE_STUDIES" &&
              pdsEducationId === PDS_EDUCATION_NOT_LINKED_VALUE &&
              !graduated,
            then: (schema) =>
              schema
                .required("Enter the total graduate units earned.")
                .integer("Graduate units must be a whole number."),
          },
        )
      : totalUnitsSchema(),
    currentHighestEducationLevel: isTranscript
      ? yup
          .string()
          .oneOf(
            TOR_EDUCATION_LEVEL_OPTIONS.map(({ value }) => value),
            "Choose College or Graduate Studies.",
          )
          .required("Choose College or Graduate Studies.")
      : yup.string().optional(),
    pdsEducationId: isTranscript
      ? yup
          .string()
          .trim()
          .required("Choose a matching PDS entry or select Not linked.")
      : yup.string().optional(),
    collegeDegreeCompleted: isTranscript
      ? yup
          .boolean()
          .when(["currentHighestEducationLevel", "pdsEducationId"], {
            is: (level: string, pdsEducationId: string) =>
              level === "COLLEGE" &&
              pdsEducationId === PDS_EDUCATION_NOT_LINKED_VALUE,
            then: (schema) =>
              schema.required("Indicate whether you completed this degree."),
            otherwise: (schema) => schema.optional(),
          })
      : yup.boolean().optional(),
    schoolName: isTranscript
      ? educationTextSchema("School name").when("pdsEducationId", {
          is: PDS_EDUCATION_NOT_LINKED_VALUE,
          then: (schema) => schema.required("Enter the name of the school."),
        })
      : educationTextSchema("School name"),
    degreeCourse: isTranscript
      ? educationTextSchema("Degree or course").when("pdsEducationId", {
          is: PDS_EDUCATION_NOT_LINKED_VALUE,
          then: (schema) => schema.required("Enter the degree or course."),
        })
      : educationTextSchema("Degree or course"),
    periodFrom: isTranscript
      ? educationYearSchema().when("pdsEducationId", {
          is: PDS_EDUCATION_NOT_LINKED_VALUE,
          then: (schema) => schema.required("Enter the start year."),
        })
      : educationYearSchema(),
    periodTo: isTranscript
      ? educationPeriodToSchema().when("pdsEducationId", {
          is: PDS_EDUCATION_NOT_LINKED_VALUE,
          then: (schema) => schema.required("Enter the end year."),
        })
      : educationPeriodToSchema(),
    highestLevelUnitsEarned: isTranscript
      ? educationTextSchema("Highest level or units earned").when(
          [
            "currentHighestEducationLevel",
            "pdsEducationId",
            "collegeDegreeCompleted",
          ],
          {
            is: (level: string, pdsEducationId: string, completed: boolean) =>
              level === "COLLEGE" &&
              pdsEducationId === PDS_EDUCATION_NOT_LINKED_VALUE &&
              completed !== true,
            then: (schema) =>
              schema.required("Enter your highest level or units earned."),
          },
        )
      : educationTextSchema("Highest level or units earned"),
    graduateDegreeType: isTranscript
      ? yup
          .string()
          .when(["currentHighestEducationLevel", "pdsEducationId"], {
            is: (level: string, pdsEducationId: string) =>
              level === "GRADUATE_STUDIES" &&
              pdsEducationId === PDS_EDUCATION_NOT_LINKED_VALUE,
            then: (schema) =>
              schema
                .oneOf(["MASTERS", "DOCTORATE"], "Choose a graduate degree type.")
                .required("Choose a graduate degree type."),
            otherwise: (schema) => schema.optional(),
          })
      : yup.string().optional(),
  });

export type DocumentUploadValues = yup.InferType<
  ReturnType<typeof documentUploadSchema>
>;
