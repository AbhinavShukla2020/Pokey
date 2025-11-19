export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-poker-darker">
      <div className="text-center">
        <h1 className="text-6xl font-bold poker-text-gradient mb-4">404</h1>
        <p className="text-xl text-poker-text-secondary mb-8">Page not found</p>
        <a href="/" className="poker-button">
          Go Home
        </a>
      </div>
    </div>
  )
}


