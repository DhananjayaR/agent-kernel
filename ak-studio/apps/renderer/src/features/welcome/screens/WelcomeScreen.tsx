// The Welcome feature's screen, mounted at /welcome (manifest.ts), outside the shell: the app shows it when no project
// is open (P2 ruling 20). Until Task 13 builds the approved screen, it is a plain screen with one "Open folder"
// button: the folder dialog (`project.chooseFolder`), then the `project.open` job on the folder chosen, shown with the
// job pattern (its step, Stop and "Show commands"). Once the job opens a project the app shows the shell.

import type { StudioError } from "@ak-studio/contract";
import { Button } from "@ak-studio/ui";
import { useState } from "react";
import { useJobIdsToShow } from "../../../shared/jobs/jobStore";
import { ErrorView } from "../../../shared/patterns/ErrorView";
import { JobProgressList } from "../../../shared/patterns/JobProgress";
import { failureOf } from "../../../shared/patterns/presentError";
import { useProjectChooseFolder } from "../../../shared/project/api/useProjectChooseFolder";
import { useProjectOpen } from "../../../shared/project/api/useProjectOpen";
import { welcomeStrings } from "../strings";

/** The job kinds this screen shows: opening a folder. */
const OPEN_KINDS = ["project.open"] as const;

export function WelcomeScreen() {
	const chooseFolder = useProjectChooseFolder();
	const open = useProjectOpen();
	const jobIds = useJobIdsToShow(OPEN_KINDS);
	const [error, setError] = useState<StudioError>();

	const openFolder = async () => {
		setError(undefined);
		try {
			const { path } = await chooseFolder.mutateAsync({});
			if (path !== undefined) await open.start({ path });
		} catch (reason) {
			setError(failureOf(reason));
		}
	};

	return (
		<section
			aria-labelledby="welcome-title"
			className="flex flex-col gap-4 p-8"
		>
			<h2
				id="welcome-title"
				className="font-heading text-ui-xl font-bold text-text"
			>
				{welcomeStrings.title}
			</h2>
			<p className="text-ui text-text-muted">{welcomeStrings.description}</p>
			<div>
				<Button
					variant="primary"
					onPress={() => {
						void openFolder();
					}}
				>
					{welcomeStrings.openFolder}
				</Button>
			</div>
			{error ? <ErrorView error={error} /> : null}
			<JobProgressList jobIds={jobIds} />
		</section>
	);
}
