import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/landing/LandingPage";
import { landingHead } from "@/components/landing/head";

export const Route = createFileRoute("/")({
  head: () => landingHead("de"),
  component: () => <LandingPage language="de" />,
});
