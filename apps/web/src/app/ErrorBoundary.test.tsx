import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error("secret note text must not be logged");
  return <p>Page content</p>;
}

function Harness({ resetKey }: { resetKey: string }) {
  const [explode, setExplode] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setExplode(false)}>
        fix
      </button>
      <ErrorBoundary resetKey={resetKey}>
        <Bomb explode={explode} />
      </ErrorBoundary>
    </>
  );
}

afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("shows a recovery card instead of a blank app, logs only the error type, and recovers on 'Try again'", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Harness resetKey="/today" />);
    expect(screen.getByRole("alert")).toHaveTextContent("This page hit an error");
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute("href", "/today");
    // Our own log line names the type only; the message (which may carry content) never reaches the console through us.
    const ours = error.mock.calls.filter((c) => String(c[0]).startsWith("page failed to render"));
    expect(ours).toEqual([["page failed to render:", "Error"]]);
    fireEvent.click(screen.getByRole("button", { name: "fix" }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("clears a failure when the route changes", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Bomb explode />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    rerender(
      <ErrorBoundary resetKey="/b">
        <Bomb explode={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });
});
