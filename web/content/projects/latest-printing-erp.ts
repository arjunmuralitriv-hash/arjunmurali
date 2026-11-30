// Converted from docs/content/case-studies/short/latest-printing-erp.json (modified 2026-11-30T01:14:28.883Z). Copy is verbatim.
// `sources` and `open` are working notes and are never rendered.
import type { Project } from './types';

export const latestPrintingErp = {
  "slug": "latest-printing-erp",
  "name": "Latest Printing & Publishing",
  "descriptor": "ERP and operational coordination",
  "industry": "Newspaper printing and publishing",
  "type": "Enterprise resource planning (ERP) system",
  "status": "[status]",
  "summary": "One operations system for a newspaper publisher, covering advertising, newspaper distribution, purchasing, attendance, payroll and accounts.",
  "challenge": null,
  "built": [
    {
      "title": "Advertising from quote to payment",
      "text": "Rate cards, quotations, release orders, invoices, receipts and credit notes run as one connected flow."
    },
    {
      "title": "Distribution to agents and routes",
      "text": "Daily supply to agents, returns, agent invoices and payments, and delivery routes with their stops."
    },
    {
      "title": "Attendance straight from devices",
      "text": "Biometric punches arrive directly from registered devices and feed shifts, leave and payroll."
    },
    {
      "title": "Answers in Malayalam or English",
      "text": "Staff ask questions in Malayalam or English and get answers from the system's own reports, within their own permissions."
    }
  ],
  "standout": {
    "figure": "96",
    "label": "Connected data models in one database, from advertising to payroll"
  },
  "stack": [
    "Next.js",
    "React",
    "TypeScript",
    "Prisma",
    "PostgreSQL",
    "Supabase",
    "Vercel",
    "C#"
  ],
  "method": "Built with an AI-assisted development workflow: 329 commits and 57 reviewed pull requests between 11 August and 2 November 2026.",
  "images": [
    {
      "label": "Advertisement booking or invoice screen, data masked, desktop",
      "ratio": "16:10"
    },
    {
      "label": "Day close statement, data masked, desktop",
      "ratio": "16:10"
    },
    {
      "label": "Assistant answering in Malayalam, phone",
      "ratio": "9:19.5"
    }
  ],
  "sources": {
    "summary": [
      "E1",
      "E2"
    ],
    "built": [
      [
        "E19"
      ],
      [
        "E20"
      ],
      [
        "E23",
        "E30"
      ],
      [
        "E32"
      ]
    ],
    "standout": [
      "E17",
      "E18"
    ],
    "method": [
      "E4",
      "E5",
      "E12",
      "E15"
    ]
  },
  "open": [
    "Status: the repository's own documents describe it as the live production system (corroborated); confirm 'Delivered' and the go-live date.",
    "Was the ERP built as part of your Liaison Officer role or as a separate engagement?",
    "Who operates the 'Latest Online' GitHub account, and did anyone else contribute requirements, code or testing?",
    "What did the company use before, and what problem prompted the system (no evidence yet, so 'challenge' is null)?",
    "May the company be named and the system shown? No screenshots exist; capture them with data masked.",
    "May Google Gemini (assistant) and ZKTeco (devices) be named publicly? They are left out of 'stack' for now.",
    "Do you have a baseline if you want speed compared with conventional development?"
  ]
} satisfies Project;
