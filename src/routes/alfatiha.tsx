import { createFileRoute } from "@tanstack/react-router";
import AlfatihaApp from "@/alfatiha/App";

export const Route = createFileRoute("/alfatiha")({
  head: () => ({
    meta: [
      { title: "Alfatiha — Tajweed" },
      { name: "description", content: "Quranic recitation practice and Tajweed learning." },
    ],
  }),
  component: AlfatihaPage,
});

function AlfatihaPage() {
  return <AlfatihaApp />;
}
