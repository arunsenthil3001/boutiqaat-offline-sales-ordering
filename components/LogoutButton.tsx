"use client";

export default function LogoutButton() {
  return (
    <button
      className="text-sm text-zinc-300 hover:text-white"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        // Hard navigation, same reasoning as the login form: guarantees a
        // fresh request with the cleared session cookie rather than racing
        // router.push against router.refresh.
        window.location.href = "/login";
      }}
    >
      Log out
    </button>
  );
}
