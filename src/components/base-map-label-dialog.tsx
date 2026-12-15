import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pin } from "@/helpers/types";

// Asks for a pin's label. Saving an empty label removes it.
export default function BaseMapLabelDialog({
  onClose,
  onSave,
  pin,
}: {
  onClose: () => void;
  onSave: (label: string) => void;
  pin: Pin;
}) {
  const [value, setValue] = useState(pin.label ?? "");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        // Kept from the document, where Escape clears the selection and Ctrl+arrow
        // rotates it. Escape closes the dialog before it would reach `onKeyDown`.
        onEscapeKeyDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(value);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {pin.label ? "Edit pin label" : "Add pin label"}
            </DialogTitle>
            <DialogDescription>
              Labels can be up to three letters or numbers, such as A or 12.
              They are shown on the map pin and in chart legends.
              {pin.label && " Leave the label empty to remove it."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="cpra-pin-label">Label</Label>
            <Input
              autoComplete="off"
              autoFocus
              id="cpra-pin-label"
              maxLength={3}
              onChange={(e) =>
                setValue(
                  e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 3),
                )
              }
              value={value}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
