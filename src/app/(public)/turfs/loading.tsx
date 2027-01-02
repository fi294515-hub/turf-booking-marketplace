export default function TurfsLoading() {
  return (
    <div className="min-h-screen bg-paper">
      <div className="h-[74px] border-b border-line bg-paper/90" />
      <div className="mx-auto max-w-[1320px] space-y-6 px-5 py-10 sm:px-8 lg:px-12">
        <div className="h-14 w-64 animate-pulse rounded-xl bg-surface" />
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-[380px] animate-pulse rounded-2xl border border-line bg-surface"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
