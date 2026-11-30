// Illustrative sales metrics for the Command Center home. No service provides these yet, so they live in the portal
// as clearly labelled demo data. Quote counts and statuses come from the quote service.
export const DEMO_METRICS = {
  period: "FY27 Q3",
  label: "Illustrative data, not from a CRM",
  quota: { attainmentPct: 62, closed: 742_000, target: 1_200_000, gap: 458_000, daysLeft: 38 },
  pipeline: { total: 3_500_000, coverageX: 7.6 },
  deals: { open: 14, avgSize: 248_600, winRatePct: 31 },
  stages: [
    { stage: "Discovery", count: 4, value: 620_000 },
    { stage: "Qualification", count: 3, value: 540_000 },
    { stage: "Proposal", count: 4, value: 1_500_000 },
    { stage: "Negotiation", count: 2, value: 640_000 },
    { stage: "Commit", count: 1, value: 220_000 },
  ],
};
