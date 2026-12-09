export default function Restricted() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold">Not available in your region</h1>
      <p className="text-mute">
        Hold 2 Earn works with Coinbase tokenized stocks, which are only offered to eligible persons outside the United
        States, and this app is not available to users in the US or in sanctioned jurisdictions.
      </p>
      <p className="text-xs text-mute">This is not investment, legal or tax advice.</p>
    </main>
  );
}
