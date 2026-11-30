/** Shown while a page's server data loads during navigation. */
export default function Loading() {
  return (
    <div className="pt-1">
      <progress className="page-progress" aria-label="Loading page" />
    </div>
  );
}
