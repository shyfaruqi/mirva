// A provider can publish its own share dialog through the Windows shell.
// Never run the generic Windows Share verb or a command at a fixed menu position.
#define NOMINMAX
#include <windows.h>
#include <shlobj.h>
#include <wrl/client.h>
#include <cwchar>
using Microsoft::WRL::ComPtr;

namespace {
struct Apartment {
    HRESULT result = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    ~Apartment() { if (SUCCEEDED(result)) CoUninitialize(); }
};
struct Menu {
    HMENU handle = CreatePopupMenu();
    ~Menu() { if (handle) DestroyMenu(handle); }
};
struct Item {
    PIDLIST_ABSOLUTE id = nullptr;
    ~Item() { CoTaskMemFree(id); }
};

bool equals(const wchar_t *a, const wchar_t *b) {
    return CompareStringOrdinal(a, -1, b, -1, TRUE) == CSTR_EQUAL;
}

// The OneDrive share command is a provider-specific canonical verb, distinct
// from Copy Link and Manage access. Google Drive may group actions in a submenu.
UINT share_id(HMENU menu, IContextMenu *context, bool in_drive = false) {
    const int count = GetMenuItemCount(menu);
    for (int i = 0; i < count; i++) {
        wchar_t label[256] = {};
        GetMenuStringW(menu, i, label, 256, MF_BYPOSITION);
        wchar_t *end = label;
        for (const wchar_t *p = label; *p && *p != L'\t'; ++p)
            if (*p != L'&') *end++ = *p;
        *end = 0;
        if (GetMenuState(menu, i, MF_BYPOSITION) & (MF_DISABLED | MF_GRAYED)) continue;
        if (auto child = GetSubMenu(menu, i)) {
            if (!in_drive && equals(label, L"Google Drive")) {
                if (UINT id = share_id(child, context, true)) return id;
            }
            continue;
        }
        UINT id = GetMenuItemID(menu, i);
        if (!id || id > 0x7fff) continue;
        wchar_t verb[256] = {};
        if (context->GetCommandString(id - 1, GCS_VERBW, nullptr,
                                     reinterpret_cast<char *>(verb), 255) == S_OK &&
            equals(verb, L"{5250E46F-BB09-D602-5891-F476DC89B701}")) return id;
        if (equals(label, L"Share with Google Drive") ||
            equals(label, L"Share with Google Drive...") ||
            (in_drive && (equals(label, L"Share") || equals(label, L"Share...") ||
                          equals(label, L"Share\u2026")))) return id;
    }
    return 0;
}
}

extern "C" int mirva_pick(HWND owner, const wchar_t *initial, wchar_t *output, size_t capacity) {
    Apartment com;
    if (FAILED(com.result)) return -1;
    ComPtr<IFileOpenDialog> dialog;
    if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER,
                                IID_PPV_ARGS(&dialog)))) return -1;
    DWORD flags = 0;
    if (FAILED(dialog->GetOptions(&flags)) ||
        FAILED(dialog->SetOptions(flags | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM |
                                  FOS_PATHMUSTEXIST | FOS_DONTADDTORECENT))) return -1;
    dialog->SetTitle(L"Choose a dedicated Mirva household folder");
    if (initial && *initial) {
        ComPtr<IShellItem> start;
        if (FAILED(SHCreateItemFromParsingName(initial, nullptr, IID_PPV_ARGS(&start))) ||
            FAILED(dialog->SetFolder(start.Get()))) return -2;
        dialog->SetOkButtonLabel(L"Verify folder");
    }
    HRESULT hr = dialog->Show(owner);
    if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return 0;
    ComPtr<IShellItem> item;
    PWSTR path = nullptr;
    if (FAILED(hr) || FAILED(dialog->GetResult(&item)) ||
        FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &path))) return -1;
    size_t length = wcslen(path);
    if (length < capacity) wmemcpy(output, path, length);
    CoTaskMemFree(path);
    return length < capacity ? static_cast<int>(length) : -1;
}

extern "C" int mirva_share(HWND owner, const wchar_t *path) {
    Apartment com;
    if (FAILED(com.result)) return -1;
    Item item;
    ComPtr<IShellFolder> parent;
    PCUITEMID_CHILD child = nullptr;
    ComPtr<IContextMenu> context;
    Menu menu;
    if (!menu.handle ||
        FAILED(SHParseDisplayName(path, nullptr, &item.id, 0, nullptr)) ||
        FAILED(SHBindToParent(item.id, IID_PPV_ARGS(&parent), &child)) ||
        FAILED(parent->GetUIObjectOf(owner, 1, &child, IID_IContextMenu, nullptr,
                                    reinterpret_cast<void **>(context.GetAddressOf()))) ||
        FAILED(context->QueryContextMenu(menu.handle, 0, 1, 0x7fff, CMF_NORMAL))) return -1;
    UINT id = share_id(menu.handle, context.Get());
    if (!id) return 0;
    CMINVOKECOMMANDINFO info = {};
    info.cbSize = sizeof(info);
    info.fMask = CMIC_MASK_NOASYNC;
    info.hwnd = owner;
    info.lpVerb = MAKEINTRESOURCEA(id - 1);
    info.nShow = SW_SHOWNORMAL;
    return SUCCEEDED(context->InvokeCommand(&info)) ? 1 : -1;
}
