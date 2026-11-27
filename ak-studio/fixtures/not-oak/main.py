import httpx
from rich import print


def main() -> None:
    print(httpx.get("https://example.com").status_code)


if __name__ == "__main__":
    main()
