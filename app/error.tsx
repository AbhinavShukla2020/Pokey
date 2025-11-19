'use client'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-poker-darker">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-poker-text-primary mb-4">Something went wrong!</h2>
        <p className="text-poker-text-secondary mb-6">{error.message}</p>
        <button
          onClick={reset}
          className="poker-button"
        >
          Try again
        </button>
      </div>
    </div>
  )
}

