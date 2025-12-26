import { ChangeEvent, useEffect, useState } from "react";
import { Header } from "../components/header";
import {
  AiOutlineMenu,
  AiFillFolder,
  AiFillFile,
  AiOutlineFolder,
} from "react-icons/ai";
import { HiOutlineChevronRight, HiOutlineChevronDown } from "react-icons/hi";
import { useSnapshot } from "valtio";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import classNames from "classnames";
import { RegisterDeviceModal } from "../components/register-modal";
import Fuse from "fuse.js";
import { Highlights } from "../components/highlights";
import { Navigation } from "../components/navigation";
import {
  setDeviceToken,
  setExaminedFileHash,
  setExaminedFileTitle,
  setSearchText,
  setShowSideBar,
  store,
} from "../state/store";

type File = {
  id: string;
  hash: string;
  type: "DocumentType" | "CollectionType";
  visibleName: string;
  lastModified: string;
  fileType?: "pdf" | "epub";
  parent?: string;
  pinned: boolean;
  lastOpened: string;
  childNodes: File[];
};

const createDataTree = (dataset: File[]) => {
  const hashTable = Object.create(null);
  dataset.forEach(
    (aData) => (hashTable[aData.id] = { ...aData, childNodes: [] })
  );
  const dataTree: File[] = [];
  dataset.forEach((aData) => {
    if (aData.parent) {
      if (hashTable[aData.parent]) {
        hashTable[aData.parent].childNodes.push(hashTable[aData.id]);
      }
    } else {
      dataTree.push(hashTable[aData.id]);
    }
  });
  return dataTree;
};

export type Highlight = {
  text: string;
  color: number;
};

const Index = () => {
  const [deviceToken, setLocalDeviceToken] = useState<string | null>(null);

  // rmapi-js handles authentication internally

  useEffect(() => {
    const token = localStorage.getItem("deviceToken");
    setLocalDeviceToken(token);
    if (token) {
      setDeviceToken(token);
    }
  }, []);

  const registerDeviceToken = (deviceToken: string) => {
    setLocalDeviceToken(deviceToken);
    setDeviceToken(deviceToken);
    localStorage.setItem("deviceToken", deviceToken);
  };

  // rmapi-js handles token refresh internally, no need for separate refresh-token call

  const filesQuery = useQuery<File[]>(
    ["files", deviceToken],
    async () => {
      const response = await axios.get("/api/files", {
        headers: {
          Authorization: `Bearer ${deviceToken}`,
        },
      });
      return response.data.files;
    },
    { enabled: !!deviceToken, staleTime: 5 * 60 * 1000 } // Cache for 5 minutes
  );

  // With rmapi-js, listItems() returns complete file data - no need for updates/missing logic
  const files = filesQuery.data || [];

  return (
    <div className="flex h-full w-full">
      <Navigation />
      <div className="h-full w-full flex flex-col">
        <Header />
        <RegisterDeviceModal
          isOpen={!deviceToken}
          setDeviceToken={(deviceToken: string) =>
            registerDeviceToken(deviceToken)
          }
        />
        <div className="flex flex-col lg:flex-row grow overflow-hidden grow">
          <div className="flex lg:w-1/3">
            <Sidebar files={files} />
          </div>
          <div className="flex grow overscroll-contain overflow-auto">
            <FileView />
          </div>
        </div>
      </div>
    </div>
  );
};

const FileView = () => {
  const { examinedFileHash, deviceToken } = useSnapshot(store);
  const { data, isLoading } = useQuery(
    ["file", examinedFileHash],
    async () => {
      const response = await axios.get(
        `/api/highlights?fileHash=${examinedFileHash}`,
        {
          headers: {
            Authorization: `Bearer ${deviceToken}`,
          },
        }
      );
      return response.data;
    },
    { enabled: !!examinedFileHash && !!deviceToken, staleTime: Infinity }
  );

  const highlights = data?.highlights;

  if (!examinedFileHash) {
    return (
      <div className="flex items-center justify-center w-full">
        <h1 className="font-remarkable text-4xl text-center px-8">
          Select a document to view highlights
        </h1>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center w-full text-center px-16">
        <h1 className="font-remarkable text-4xl animate-bounce">Loading</h1>
      </div>
    );
  }

  return <Highlights highlights={highlights} />;
};

const File = ({ file }: { file: File }) => {
  const { examinedFileHash } = useSnapshot(store);
  const [expanded, setExpanded] = useState(false);

  return (
    <div key={file.id}>
      <div
        className={classNames(
          "flex flex-nowrap items-center gap-x-2 cursor-pointer",
          {
            "transition ease-in-out duration-100 hover:bg-gray-100":
              examinedFileHash !== file.hash,
            "bg-sky-100": examinedFileHash === file.hash,
          }
        )}
        onClick={() => {
          if (file.type === "CollectionType" && file.childNodes.length) {
            setExpanded((state) => !state);
            return;
          }
          if (file.type === "DocumentType") {
            setExaminedFileHash(file.hash);
            setExaminedFileTitle(file.visibleName);
            setShowSideBar(false);
            return;
          }
        }}
      >
        {file.type === "CollectionType" && file.childNodes.length ? (
          <>
            {!expanded ? <HiOutlineChevronRight /> : null}
            {expanded ? <HiOutlineChevronDown /> : null}
          </>
        ) : null}
        {file.type === "CollectionType" && file.childNodes.length ? (
          <AiFillFolder />
        ) : null}
        {file.type === "CollectionType" && !file.childNodes.length ? (
          <AiOutlineFolder className="ml-6" />
        ) : null}
        {file.type === "DocumentType" && !file.childNodes?.length ? (
          <AiFillFile className="ml-6" style={{ minWidth: "1rem" }} />
        ) : null}
        <div
          className={classNames({
            "transition ease-in-out duration-100 hover:bg-gray-100":
              examinedFileHash !== file.hash,
            "bg-sky-100": examinedFileHash === file.hash,
          })}
        >
          {file.visibleName}
        </div>
      </div>
      <div className="flex flex-col ml-6">
        {expanded &&
          file.childNodes
            .sort(
              (a, b) =>
                a.type.localeCompare(b.type) ||
                a.visibleName.localeCompare(b.visibleName)
            )
            .map((file) => <File file={file} key={file.id} />)}
      </div>
    </div>
  );
};

const Sidebar = ({ files }: { files: File[] }) => {
  const { searchText, showSideBar, filter } = useSnapshot(store);

  const filteredFiles = files.filter((file) => {
    if (file.type !== "DocumentType") {
      return false;
    }
    if (filter === "none") {
      return true;
    }
    if (filter === "favourites") {
      return file.pinned;
    }
    if (filter === "pdf") {
      return file.fileType === "pdf";
    }

    if (filter === "ebook") {
      return file.fileType === "epub";
    }
  });

  const fuse = new Fuse(filteredFiles, {
    keys: ["visibleName"],
    includeScore: true,
    threshold: 0.4,
  });

  const searchResults = fuse.search(searchText);
  const fileTree = createDataTree(files);

  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    setSearchText(event.target.value);
  };

  return (
    <div className="flex flex-col lg:border-r z-10 w-full">
      <div
        className="flex lg:hidden gap-x-6 items-center cursor-pointer py-4 px-6"
        onClick={() => setShowSideBar(!showSideBar)}
      >
        <AiOutlineMenu className="w-6 h-6" />
        <div className="text-lg font-bold">Files</div>
      </div>
      <div
        className={classNames("w-full lg:inline px-6 lg:pt-6", {
          inline: showSideBar,
          hidden: !showSideBar,
        })}
      >
        <input
          type="text"
          className={classNames(
            "w-full appearance-none border w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
          )}
          value={searchText}
          placeholder="Search"
          onChange={onSearch}
        />
      </div>
      <div
        className={classNames(
          "lg:inline top-44 overflow-auto whitespace-nowrap bottom-0 left-0 right-0 flex flex-col bg-white h-full py-4 px-6",
          {
            absolute: showSideBar,
            hidden: !showSideBar,
          }
        )}
      >
        {!searchText && filter === "none"
          ? fileTree
              .sort(
                (a, b) =>
                  a.type.localeCompare(b.type) ||
                  a.visibleName.localeCompare(b.visibleName)
              )
              .map((file) => <File file={file} key={file.id} />)
          : searchResults.length
          ? searchResults.map((result) => (
              <File file={result.item} key={result.item.id} />
            ))
          : filteredFiles.map((file) => <File file={file} key={file.id} />)}
      </div>
    </div>
  );
};

export default Index;
