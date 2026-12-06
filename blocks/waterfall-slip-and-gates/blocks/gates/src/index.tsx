import { mount } from "../../../shared/mount.tsx"
import { notionIO, useTasks } from "../../../shared/notion-store.ts"
import { GatesView } from "./GatesView.tsx"
import "./style.css"

const Block = () => <GatesView data={useTasks()} io={notionIO} />

mount(<Block />)
