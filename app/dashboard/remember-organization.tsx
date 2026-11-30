"use client";

import { useEffect } from "react";

/**
 * Remembers the last-viewed organization in a first-party cookie so the
 * dashboard can restore it after reloads (e.g. theme changes). This is a
 * UI preference hint only — the server still validates membership before
 * granting access.
 */
export default function RememberOrganization({
  organizationId,
}: {
  organizationId: string;
}) {
  useEffect(() => {
    document.cookie = `truxera-organization=${encodeURIComponent(
      organizationId,
    )}; path=/; max-age=31536000; samesite=lax`;
  }, [organizationId]);

  return null;
}
