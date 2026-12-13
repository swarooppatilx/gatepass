/** Same footprint as EventCard so the grid doesn't jump when the data arrives. */
export function EventCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3 motion-safe:animate-pulse">
      <div className="aspect-[16/10] rounded-xl bg-kumo-recessed" />
      <div className="flex flex-col gap-2">
        <div className="h-3.5 w-1/3 rounded bg-kumo-recessed" />
        <div className="h-5 w-4/5 rounded bg-kumo-recessed" />
        <div className="h-3.5 w-1/2 rounded bg-kumo-recessed" />
      </div>
    </div>
  );
}
