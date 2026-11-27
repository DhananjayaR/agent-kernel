// The not-an-OAK-project modals (brief 02's Start-Welcome-NotAProject and the canvas's family beside it; P2 design gate
// row (a)): after an open finds no OAK project in a folder, one modal names the folder and what it is.
//
// - A folder of something else ("No OAK project in {folder}"), a Python project without OAK, an empty folder: "Cancel",
//   "Create a project here" (shown, not runnable until P4, with its reason under the words) and "Choose another
//   folder", the primary action while creating is not yet there.
// - A folder the app may not list: the danger icon beside the words, "Cancel", "Try again" (the same folder again)
//   and "Choose another folder" (primary). No "Create a project here".
//
// Every action closes the modal (WelcomeScreen dismisses it for that open); Escape is Cancel.

import { Button, Modal } from "@ak-studio/ui";
import { IconCircleX } from "@tabler/icons-react";
import type { NotAProjectKind } from "../model/useOpening";
import { welcomeStrings } from "../strings";

const text = welcomeStrings.notAProject;

const WORDS: Record<
	NotAProjectKind,
	{ title: (folder: string) => string; body: string }
> = {
	other: { title: text.otherTitle, body: text.otherBody },
	python: { title: text.pythonTitle, body: text.pythonBody },
	empty: { title: text.emptyTitle, body: text.emptyBody },
	unreadable: { title: text.unreadableTitle, body: text.unreadableBody },
};

export interface NotAProjectModalProps {
	/** Which modal; none closes it. */
	kind: NotAProjectKind | undefined;
	/** The folder's name. */
	folder: string;
	/** Cancel, or Escape: the modal goes for good. */
	onCancel: () => void;
	/** The folder dialog again. */
	onChooseAnother: () => void;
	/** Opens the same folder again (an unreadable folder only). */
	onTryAgain: () => void;
}

export function NotAProjectModal({
	kind,
	folder,
	onCancel,
	onChooseAnother,
	onTryAgain,
}: NotAProjectModalProps) {
	// The last kind stays drawn while the modal fades out.
	const shown = kind ?? "other";
	const words = WORDS[shown];
	const unreadable = shown === "unreadable";
	return (
		<Modal
			isOpen={kind !== undefined}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
			title={words.title(folder)}
			actions={() => (
				<>
					<Button variant="secondary" onPress={onCancel}>
						{text.cancel}
					</Button>
					{unreadable ? (
						<Button variant="secondary" onPress={onTryAgain}>
							{text.tryAgain}
						</Button>
					) : (
						<Button
							variant="secondary"
							isDisabled
							aria-describedby="not-a-project-create-later"
						>
							{text.createHere}
						</Button>
					)}
					<Button variant="primary" onPress={onChooseAnother}>
						{text.chooseAnother}
					</Button>
				</>
			)}
		>
			<div className="flex items-start gap-3">
				{unreadable ? (
					<IconCircleX
						aria-hidden="true"
						className="mt-px size-5 shrink-0 text-text-status-danger"
					/>
				) : null}
				<div className="flex min-w-0 flex-col gap-2">
					<p className="text-ui text-text break-words">{words.body}</p>
					{unreadable ? null : (
						<p
							id="not-a-project-create-later"
							className="text-ui-sm text-text-muted"
						>
							{text.createLater}
						</p>
					)}
				</div>
			</div>
		</Modal>
	);
}
