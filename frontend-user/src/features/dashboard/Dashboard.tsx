import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/load-error";
import GroupList from "../groups/GroupList";
import CreateGroupModal from "../groups/CreateGroupModal";
import { FriendsSummaryBanner } from "../users/components/FriendsSummaryBanner";
import { computeFriendsSummary } from "../users/friendsLedger";
import { useLedger } from "../../hooks/useLedger";
import { GettingStarted } from "./GettingStarted";
import { PeopleToSettle } from "./PeopleToSettle";
import { WaitingForYou } from "./WaitingForYou";

function Dashboard() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { groups, ledger, isLoading, isError, retry } = useLedger({ detail: true });
  const people = ledger?.counterparties ?? [];

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex justify-center py-12" role="status" aria-label="Loading your balances">
          <Loader2 className="animate-spin text-brand" size={32} />
        </div>
      );
    }
    if (isError) {
      return <LoadError what="your balances" onRetry={retry} />;
    }
    if (!groups?.length && people.length === 0) {
      return (
        <div className="space-y-6">
          <GettingStarted onCreateGroup={() => setIsModalOpen(true)} />
          <WaitingForYou />
        </div>
      );
    }
    return (
      <div className="space-y-6">
        <h1 className="sr-only">Dashboard</h1>
        <FriendsSummaryBanner summary={computeFriendsSummary(people)} />
        <WaitingForYou />
        <div className="grid gap-6 lg:grid-cols-3">
          {/* First on phones, where who to settle with matters more than the list of groups. */}
          <section aria-labelledby="people-heading" className="lg:order-last">
            <h2 id="people-heading" className="mb-3 flex h-8 items-center text-lg font-semibold">
              Open balances
            </h2>
            <PeopleToSettle people={people} />
          </section>
          <section aria-labelledby="groups-heading" className="lg:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 id="groups-heading" className="text-lg font-semibold">
                Your groups
              </h2>
              <Button variant="outline" onClick={() => setIsModalOpen(true)}>
                <Plus aria-hidden />
                Create group
              </Button>
            </div>
            <GroupList />
          </section>
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout breadcrumbs={[{ label: "Dashboard" }]}>
      {renderContent()}
      <CreateGroupModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </DashboardLayout>
  );
}

export default Dashboard;
