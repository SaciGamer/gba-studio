import { IFileSettings } from "./IBaseSettings";

export interface IProjectSettings extends IFileSettings {
    id?: string;
    _resourceType: 'project';
    name: string;
    author: string;
    notes: string;
    cartridgeImage?: string | null;
    webCartridgeIntro?: boolean;
    createdFromBlank?: boolean;
}

export interface ProjectContextType {
    // Project Settings
    project: IProjectSettings | null;
    setProject: React.Dispatch<React.SetStateAction<IProjectSettings | null>>;
}
