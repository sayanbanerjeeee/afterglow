export default function Loading() {
  return (
    <div className="archive" role="status" aria-label="Loading memories">
      <div className="skeletons">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} />
        ))}
      </div>
    </div>
  );
}
