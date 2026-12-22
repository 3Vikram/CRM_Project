import { Link } from 'react-router-dom'

export default function AccountsIntegrationPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F7F3] px-6 py-12">
      <section className="w-full max-w-xl rounded-2xl border border-[#EFECE5] bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-serif font-bold text-gray-900">Accounts</h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          The Accounts application is not integrated yet. Its dedicated route is ready for integration.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex text-sm font-medium text-gray-900 underline-offset-4 hover:underline"
        >
          Back to module selection
        </Link>
      </section>
    </main>
  )
}
