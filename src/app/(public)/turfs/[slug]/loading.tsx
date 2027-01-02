export default function TurfDetailLoading() {
  return (
    <div className="min-h-screen bg-paper">
      <div className="h-[74px] border-b border-line bg-paper/90" />
      <div className="mx-auto max-w-[1320px] space-y-6 px-5 py-8 sm:px-8 lg:px-12">
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="h-[420px] animate-pulse rounded-2xl border border-line bg-surface lg:col-span-8" />
          <div className="h-[420px] animate-pulse rounded-2xl border border-line bg-surface lg:col-span-4" />
        </div>
      </div>
    </div>
  );
}
