/** The fold arrow beside a collapsible heading (deck categories, Stats sections). It points right;
 *  each place rotates it to point down while open, so both behave and look the same. */
function Chevron({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default Chevron
