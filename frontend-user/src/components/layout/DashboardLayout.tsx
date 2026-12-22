import React, { useState } from "react";
import { Link, useMatch } from "react-router-dom";
import { Plus } from "lucide-react";
import { AppSidebar } from "../app-sidebar";
import { BottomNav } from "./BottomNav";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";

import { useAuthStore } from "../../store/authStore";
import { useIsMobile } from "@/hooks/use-mobile";
import { ModeToggle } from "@/components/mode-toggle";
import { NewExpenseDialog } from "../../features/expenses/NewExpenseDialog";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

interface BreadcrumbData {
  label: string;
  href?: string;
}

interface DashboardLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbData[];
}

const DashboardLayout = ({ children, breadcrumbs }: DashboardLayoutProps) => {
  const { user } = useAuthStore();
  const isMobile = useIsMobile();
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  // A group's page has its own "Add expense"; one button per screen should stand out.
  const isGroupPage = !!useMatch("/groups/:id");
  const pageName = breadcrumbs?.at(-1)?.label;

  return (
    <SidebarProvider>
      <title>{pageName ? `${pageName} · Splitz` : "Splitz"}</title>
      <AppSidebar />
      <SidebarInset className="h-svh overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border px-4 bg-background md:h-16">
          <SidebarTrigger className="-ml-1" />
          <div className="mr-4 ml-2 min-w-0">
            {breadcrumbs && breadcrumbs.length > 0 && (
              <Breadcrumb>
                <BreadcrumbList className="flex-nowrap">
                  {breadcrumbs.map((crumb, index) => (
                    <React.Fragment key={index}>
                      <BreadcrumbItem className="min-w-0">
                        {crumb.href ? (
                          <BreadcrumbLink render={<Link to={crumb.href} />}>
                            {crumb.label}
                          </BreadcrumbLink>
                        ) : (
                          <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                        )}
                      </BreadcrumbItem>
                      {index < breadcrumbs.length - 1 && <BreadcrumbSeparator />}
                    </React.Fragment>
                  ))}
                </BreadcrumbList>
              </Breadcrumb>
            )}
          </div>
          <div className="flex-1" />
          <div className="flex shrink-0 items-center gap-3">
            {!isMobile && (
              <Button
                variant={isGroupPage ? "outline" : "default"}
                onClick={() => setIsAddingExpense(true)}
              >
                <Plus aria-hidden />
                New expense
              </Button>
            )}
            <ModeToggle />
            {!isMobile && user && (
              <div className="text-sm font-medium text-foreground">
                Hi, {user.username}
              </div>
            )}
          </div>
        </header>
        <div className="flex flex-1 flex-col overflow-y-auto bg-background p-4 md:p-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </div>
        {isMobile && <BottomNav onNewExpense={() => setIsAddingExpense(true)} />}
      </SidebarInset>
      {isAddingExpense && <NewExpenseDialog onClose={() => setIsAddingExpense(false)} />}
    </SidebarProvider>
  );
};

export default DashboardLayout;
