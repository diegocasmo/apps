export function Logo({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64">
      <path fill="#193cab" d="M2 43 32 28 62 43 32 58Z" />
      <path fill="#4267ed" d="M2 32 32 17 62 32 32 47Z" />
      <path fill="#86adff" d="M2 21 32 6 62 21 32 36Z" />
    </svg>
  )
}
