import { EmptyState, PageHead } from "../../design/components";

function today(): string {
  return new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date());
}

export function TodayPage() {
  return (
    <>
      <PageHead title="Today" sub={today()} />
      <div className="section">
        <span>Check-ins</span>
      </div>
      <EmptyState title="No habits yet">Habits, check-ins and streaks arrive in phase 2. Your settings and notebook already sync.</EmptyState>
      <div className="section">
        <span>Main Commitment</span>
      </div>
      <EmptyState title="Nothing committed">Planning arrives in phase 4.</EmptyState>
    </>
  );
}

export function HabitsPage() {
  return (
    <>
      <PageHead title="Habits" />
      <EmptyState title="No habits yet">Build, Reduce and Quit habits with honest streak rules arrive in phase 2.</EmptyState>
    </>
  );
}

export function PlanPage() {
  return (
    <>
      <PageHead title="Plan" />
      <EmptyState title="Nothing planned">Projects, tasks, blocks and the weekly review arrive in phases 4 and 5.</EmptyState>
    </>
  );
}
