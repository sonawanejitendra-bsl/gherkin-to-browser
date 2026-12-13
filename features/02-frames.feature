Feature: Customer tools
  Scenario: Work inside nested frames and return to the main page
    Given I open "frames.html"
    When I switch to the frame "customer"
    And I type "QA example" into "Customer"
    And I click "Save"
    Then the "Customer" equals "QA example"
    And the "Status" equals "Saved"
    When I switch to the frame "customer" then "actions"
    And I click "Confirm" and dismiss the dialog
    Then the browser dialog message equals "Continue?"
    And the "Status" equals "Cancelled"
    When I return to the main page
    Then the "Status" equals "Main page"
