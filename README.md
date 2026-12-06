# Spot <!-- omit from toc -->

- [Motivation](#motivation)
- [Existing Solutions?](#existing-solutions)
- [Spot](#spot)
  - [Demo Usage](#demo-usage)
  - [Create](#create)
  - [Running Work on Agent](#running-work-on-agent)
  - [Dashboard](#dashboard)
  - [In](#in)
  - [Out](#out)
  - [Prompts](#prompts)
    - [Metrics](#metrics)
    - [Prompt History](#prompt-history)
    - [Receipts](#receipts)
  - [Artifacts](#artifacts)
  - [Settings](#settings)
  - [GitHub Extension](#github-extension)

## Motivation

When communicating with co-workers on Teams, a junior jokingly asked me if I was prompting him, since I sent a paragraph with instructions on what I wanted him to do.

After thinking about that, I realized that yes, I did kind of want to prompt my teammates.

Often times at work, the Microsoft Teams chats get disorganized and I find myself having to pluck out "What do I actually need to execute action on today?" from the chit-chat, questions and debates that happen within the same chats.

Then when it comes time for pull requests for code, people ping in Teams channels. Yet another source of tasking besides Jira and email that I need to account for.

I checked out Slack and [they pretty much handle pull request sharing the same way](https://slack.com/blog/collaboration/coordinating-pull-requests-and-code-reviews-in-slack). AKA - pull request chat/channel, pinging people and linking PR URLs. So this isn't just an issue with Microsoft Teams.

Can we streamline the work process?

![](.docs/readme/workflow-inefficiency.svg)


## Existing Solutions?

The closest tool I could find for what I wanted was [Linear](https://linear.app/):

![](.docs/readme/linear.png)

>Founded in 2019, Linear has become the tool of choice for more than 50,000 companies (including OpenAI, Coinbase, and Ramp) to plan, build, and ship their products.

Full list of features can be seen by scrolling down their [pricing page](https://linear.app/pricing).

Linear.app seems like a generic all-in-one dashboard/agentic wrapper, similar to something like ChatGPT's desktop app, with extra features and organization tools.

Linear has recently been valued at [$2.5 billion](https://linear.app/now/sharing-growth-with-the-people-building-linear). 

I think a weakness of Linear is **feature overload**. I could see people - especially non-technical people - struggling to learn how to efficiently use this application.

<p align="center">
  <img src=".docs/readme/linear-settings.gif" width="100"/>
</p>
<p align="center"><em>Linear's Settings menu</em></p>

## Spot

![](.docs/readme/spot-flow.svg)

- [VISUAL_IMPROVEMENTS.md](.docs/VISUAL_IMPROVEMENTS.md)

### Demo Usage

```sh
docker pull ghcr.io/ashfordhill/spot:latest
docker run --rm -p 127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 ghcr.io/ashfordhill/spot:latest
```

Then open http://localhost:4510 as Ash and http://localhost:4511 as Bob, each in a window of its own.

### Create

![](.docs/readme/spot-create.png)

- Sending work to someone else

### Running Work on Agent

![](.docs/readme/spot-run.png)

Open incoming Spots and do one of:

- Run the Spot on one of your agents
- Send back the Spot to the requester, with a rejection reason
- Forward the Spot onto someone else

### Dashboard

![](.docs/readme/spot-dashboard.gif)

- Work that's being run or needs human intervention or is done.
- Not super clear here; the user icons in the Dashboard are icons of the task requester.

### In

![](.docs/readme/spot-in.png)

- Incoming requests from others.

### Out

![](.docs/readme/spot-out.png)


### Prompts

#### Metrics

![](.docs/readme/spot-metrics.png)

- Maybe something can be done to help each other improve prompts or find patterns in prompting. Need to collect some form of data I suppose.

#### Prompt History

![](.docs/readme/spot-prompts.gif)

- Keep track of sent prompts and hop to them easily. These can also be part of data

#### Receipts

![](.docs/readme/spot-receipt.png)

- Hand-wavey receipts after agent is done executing

### Artifacts

![](.docs/readme/spot-artifacts.png)

- Not sure where things should live but most work requests result in some type of artifact (even if it's just a URL to the completed work)

### Settings

![](.docs/readme/spot-settings.png)


### GitHub Extension

![](.docs/readme/spot-github.png)


- One issue I have with GitHub's system is that comment replies/chains and mentions are hard to keep track of. It'd be nice to have an all-in-one spot for those notification and to address comments/replies in-line, opening the GitHub page only if really necessary.
- The GitHub inbox/notification system isn't great - I've tried using it and so have my teammates and it hasn't stuck.