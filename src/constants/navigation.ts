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
        label: "Create account",
        href: "/register",
        icon: DocumentTextIcon,
        available: true,
      },
      {
        label: "Applicant workflow",
        href: "/workflow",
        icon: ClipboardDocumentCheckIcon,
        available: true,
      },
    ],
  },
];

const roleNavigation: Record<UserRole, NavigationSection[]> = {
  DIVISION_ASSESSOR: [{ title: "Workspace", items: [{ label: "Division Office", href: "/division-office", icon: ClipboardDocumentCheckIcon, available: true }] }],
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
  EVALUATOR: [],
  SCHOOL_HEAD: [],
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
          label: "Positions and criteria",
          href: "/hr/criteria",
          icon: AdjustmentsHorizontalIcon,
          available: true,
        },
        {
          label: "Schools and School Heads",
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
  const normalizedRole = role === "DEPED_EMPLOYEE" ? "APPLICANT" : role;
  const notificationsSection: NavigationSection = {
    title: "Account",
    items: [
      {
        label: "Notifications",
        href:
          normalizedRole === "APPLICANT"
            ? "/applicant/notifications"
            : "/notifications",
        icon: BellIcon,
        available: true,
      },
    ],
  };

  return normalizedRole === "SCHOOL_HEAD"
    ? roleNavigation[normalizedRole]
    : [...roleNavigation[normalizedRole], notificationsSection];
}

export function getSchoolNavigation(isHead: boolean): NavigationSection[] {
  return [
    {
      title: isHead ? "School Head" : "School review",
      items: [
        {
          label: isHead ? "School Head workspace" : "Assigned applications",
          href: "/school-work",
          icon: AcademicCapIcon,
          available: true,
          activePathPrefixes: ["/school-work/applications"],
        },
      ],
    },
    ...(isHead
      ? [
          {
            title: "School team",
            items: [
              {
                label: "Role assignments",
                href: "/school-work/team",
                icon: UserIcon,
                available: true,
              },
            ],
          },
        ]
      : []),
    {
      title: "Account",
      items: [
        {
          label: "Notifications",
          href: "/school-work/notifications",
          icon: BellIcon,
          available: true,
        },
      ],
    },
  ];
}
