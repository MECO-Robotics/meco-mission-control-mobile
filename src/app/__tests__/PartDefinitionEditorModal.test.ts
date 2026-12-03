import { createElement, Fragment } from "react";
import { Button } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { PartDefinitionEditorModal } from "../editorModals/PartDefinitionEditorModal";
import { usePartDefinitionEditor } from "../editorModals/usePartDefinitionEditor";
import { mecoSnapshot } from "../../data/__tests__/fixtures/mockData";

function Editor({ mutate }: { mutate: (path: string, init: RequestInit) => Promise<boolean> }) {
  const editor = usePartDefinitionEditor({ partDefinitions: mecoSnapshot.partDefinitions, canCreateParts: true, mutate });
  return createElement(Fragment, null,
    createElement(Button, { title: "Open part", onPress: editor.open }),
    createElement(PartDefinitionEditorModal, { editor, appResponsiveStyles: { calloutBody: {}, calloutBox: {}, calloutTitle: {} } }),
  );
}

test("saving an uncertain creation does not submit a duplicate request", async () => {
  const mutate = jest.fn(async (_path: string, _init: RequestInit) => false);
  const view = render(createElement(Editor, { mutate }));
  fireEvent.press(view.getByRole("button", { name: "Open part" }));
  fireEvent.changeText(view.getByLabelText("Name"), "Bracket");
  fireEvent.changeText(view.getByLabelText("Part number"), "BR-1");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Create part definition" })));
  expect(view.getByText(/Could not confirm the part definition was saved/)).toBeTruthy();
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Create part definition" })));
  expect(mutate).toHaveBeenCalledTimes(1);
});
