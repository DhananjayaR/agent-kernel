from agentkernel.cli import CLI
from agentkernel.openai import OpenAIModule
from agents import Agent

assistant = Agent(name="assistant", model="gpt-4o", instructions="Answer briefly.")

OpenAIModule([assistant])

if __name__ == "__main__":
    CLI.main()
