import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SYNC_LABEL, SyncPill } from "./SyncPill";

describe("SyncPill", () => {
  it.each(["saving", "synced", "not-synced", "conflict"] as const)("names the %s state in text", (state) => {
    render(<SyncPill state={state} />);
    const el = screen.getByRole("status");
    expect(el).toHaveTextContent(SYNC_LABEL[state]);
    expect(el.className).toContain(`sync-${state}`);
  });
});
