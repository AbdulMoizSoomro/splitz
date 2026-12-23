import { useState } from "react";
import { Plus } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import GroupList from "./GroupList";
import CreateGroupModal from "./CreateGroupModal";

const GroupsPage = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <DashboardLayout breadcrumbs={[{ label: "Groups" }]}>
      <div className="mb-5 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-foreground">Your Groups</h1>
        <Button variant="outline" onClick={() => setIsModalOpen(true)}>
          <Plus aria-hidden />
          Create group
        </Button>
      </div>
      <GroupList />
      <CreateGroupModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </DashboardLayout>
  );
};

export default GroupsPage;
