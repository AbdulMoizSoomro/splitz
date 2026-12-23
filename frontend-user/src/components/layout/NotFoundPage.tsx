import { Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import DashboardLayout from "./DashboardLayout";

const NotFoundPage = () => (
  <DashboardLayout breadcrumbs={[{ label: "Page not found" }]}>
    <EmptyState
      icon={Compass}
      title="This page doesn't exist"
      action={
        <Link to="/" className={buttonVariants()}>
          Go to dashboard
        </Link>
      }
    >
      The link may be old or mistyped. Your groups and balances are still there.
    </EmptyState>
  </DashboardLayout>
);

export default NotFoundPage;
