import {
  BellIcon,
  ClipboardDocumentCheckIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  AcademicCapIcon,
  AdjustmentsHorizontalIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  UserIcon,
  BriefcaseIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";
import type { UserRole } from "./roles";

type NavigationIcon = typeof Squares2X2Icon;

type NavigationItem = {
  label: string;
  href: string;
  icon: NavigationIcon;
  available: boolean;
  activePathPrefixes?: string[];
};

export type NavigationSection = {
  title: string;
  items: NavigationItem[];
};

const publicNavigation: NavigationSection[] = [
  {
    title: "Welcome",
    items: [
      { label: "Sign in", href: "/", icon: UserIcon, available: true },
      {
        label: "Applicant registration",
        href: "/register",
        icon: DocumentTextIcon,
        available: true,
      },
    ],
  },
];

const roleNavigation: Record<UserRole, NavigationSection[]> = {
  DEPED_EMPLOYEE: [],
  APPLICANT: [
    {
      title: "Workspace",
      items: [
        {
          label: "Dashboard",
          href: "/applicant/dashboard",
          icon: Squares2X2Icon,
          available: true,
        },
        {
          label: "Browse jobs",
          href: "/applicant/jobs",
          icon: MagnifyingGlassIcon,
          available: true,
        },
        {
          label: "My applications",
          href: "/applicant/applications",
          icon: DocumentTextIcon,
          available: true,
        },
        {
          label: "Notifications",
          href: "/applicant/notifications",
          icon: BellIcon,
          available: true,
        },
      ],
    },
    {
      title: "My profile",
      items: [
        {
          label: "Personal data sheet",
          href: "/applicant/pds",
          icon: ClipboardDocumentCheckIcon,
          available: true,
        },
        {
          label: "Documents",
          href: "/applicant/documents",
          icon: FolderOpenIcon,
          available: true,
        },
      ],
    },
  ],
  EVALUATOR: [
    {
      title: "Evaluation",
      items: [
        {
          label: "Assigned applicants",
          href: "/evaluator/evaluation-schedules",
          icon: AcademicCapIcon,
          available: true,
          activePathPrefixes: ["/evaluator/applications"],
        },
      ],
    },
  ],
  DOCUMENT_REVIEWER: [
    {
      title: "Documents",
      items: [
        {
          label: "Review queue",
          href: "/document-reviewer/documents",
          icon: ClipboardDocumentCheckIcon,
          available: true,
          activePathPrefixes: ["/document-reviewer/applicants"],
        },
      ],
    },
  ],
  HR: [
    {
      title: "Hiring",
      items: [
        {
          label: "Dashboard",
          href: "/hr/dashboard",
          icon: Squares2X2Icon,
          available: true,
        },
        {
          label: "Job postings",
          href: "/hr/postings",
          icon: ShieldCheckIcon,
          available: true,
          activePathPrefixes: ["/hr/applications"],
        },
        {
          label: "Evaluation schedules",
          href: "/hr/schedules",
          icon: ClockIcon,
          available: true,
        },
        {
          label: "Positions and criteria",
          href: "/hr/criteria",
          icon: AdjustmentsHorizontalIcon,
          available: true,
        },
        {
          label: "Schools and evaluators",
          href: "/hr/schools",
          icon: AcademicCapIcon,
          available: true,
        },
      ],
    },
  ],
  SDS: [
    {
      title: "Hiring",
      items: [
        {
          label: "Job postings",
          href: "/sds/postings",
          icon: BriefcaseIcon,
          available: true,
        },
        {
          label: "Decision history",
          href: "/sds/decisions",
          icon: ClockIcon,
          available: true,
          activePathPrefixes: ["/sds/applications"],
        },
      ],
    },
  ],
  ASDS: [
    {
      title: "Hiring",
      items: [
        {
          label: "Job postings",
          href: "/asds/postings",
          icon: BriefcaseIcon,
          available: true,
        },
      ],
    },
  ],
  SUPER_ADMIN: [
    {
      title: "Administration",
      items: [
        {
          label: "Evaluator assignments",
          href: "/admin/assignments?filter=unassigned",
          icon: ClipboardDocumentCheckIcon,
          available: true,
        },
        {
          label: "Invitations",
          href: "/admin/invitations",
          icon: EnvelopeIcon,
          available: true,
        },
        {
          label: "Account roles",
          href: "/admin/roles",
          icon: UserIcon,
          available: true,
        },
      ],
    },
  ],
};

export function getNavigation(role: UserRole | null) {
  if (!role) return publicNavigation;
  return roleNavigation[role === "DEPED_EMPLOYEE" ? "APPLICANT" : role];
}
