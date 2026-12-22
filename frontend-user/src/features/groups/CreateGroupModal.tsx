import React, { useState } from "react";
import axios, { AxiosError } from "axios";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { queryKeys } from "../../lib/queryKeys";
import { groupService } from "./groupService";
import MemberPicker from "./MemberPicker";

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called instead of `onClose` once the group exists, for callers that carry on from there. */
  onCreated?: () => void;
  /** Why the user is being asked to create a group, when they did not ask to. */
  intro?: string;
}

interface ApiError {
  message: string;
}

const CreateGroupModal = ({
  isOpen,
  onClose,
  onCreated = onClose,
  intro,
}: CreateGroupModalProps) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedFriends, setSelectedFriends] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");

  const queryClient = useQueryClient();

  const createGroupMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        setNameError("Group name is required");
        throw new Error("Name required");
      }

      return await groupService.createGroup({
        name,
        description,
        memberUserIds: selectedFriends,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.groups() });
      toast.success("Group created");
      resetForm();
      onCreated();
    },
    onError: (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const axiosError = err as AxiosError<ApiError>;
        if (axiosError.message !== "Name required") {
          setError(
            axiosError.response?.data?.message || "Failed to create group",
          );
        }
      } else if (err instanceof Error) {
        if (err.message !== "Name required") {
          setError(err.message);
        }
      } else {
        setError("Failed to create group");
      }
    },
  });

  const resetForm = () => {
    setName("");
    setDescription("");
    setSelectedFriends([]);
    setError("");
    setNameError("");
  };

  const toggleFriend = (id: number) => {
    setSelectedFriends((prev) =>
      prev.includes(id) ? prev.filter((fid) => fid !== id) : [...prev, id],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setNameError("");
    setError("");
    createGroupMutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Create new group</DialogTitle>
          {intro && <DialogDescription>{intro}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-4">
            <Field>
              <FieldLabel htmlFor="group-name">Group Name</FieldLabel>
              <Input
                id="group-name"
                placeholder="e.g. Flat 4B, summer trip"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (e.target.value) setNameError("");
                }}
              />
              {nameError && <FieldError>{nameError}</FieldError>}
            </Field>

            <Field>
              <FieldLabel htmlFor="group-description">Description (optional)</FieldLabel>
              <Input
                id="group-description"
                placeholder="What is this group for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-2 block">
              Add Members
            </label>
            <MemberPicker
              selectedIds={selectedFriends}
              onToggle={toggleFriend}
              placeholder="Search by name or username"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-negative/10 p-3 text-sm text-negative">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => {
                resetForm();
                onClose();
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={createGroupMutation.isPending}
            >
              {createGroupMutation.isPending ? (
                <>
                  <Loader2 size={18} className="animate-spin mr-2" />
                  Creating...
                </>
              ) : (
                "Create Group"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateGroupModal;
