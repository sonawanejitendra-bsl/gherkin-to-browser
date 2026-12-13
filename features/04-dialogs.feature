Feature: Dialog decisions
  Scenario: Answer a confirmation, a prompt and a named page dialog
    Given I open "controls.html"
    When I click "Confirm" and accept the dialog
    Then the browser dialog message equals "Continue?"
    And the "Status" equals "Accepted"
    When I click "Ask" and accept the prompt with "Training"
    Then the "Status" equals "Training"
    When I click "Show question"
    And I click "Yes" in the "Confirm" dialog
    Then the "Status" equals "Yes"
    When I click "Show question"
    And I click "Cancel" in the "Confirm" dialog
    Then the "Status" equals "Cancel"
    When I click "Show question"
    And I click "OK" in the "Confirm" dialog
    Then the "Status" equals "OK"
